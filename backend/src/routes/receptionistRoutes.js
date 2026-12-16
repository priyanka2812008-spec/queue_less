const express = require('express');
const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { walkInSchema } = require('../validators/schemas');
const { getTodayDateStr } = require('../services/dateHelper');
const {
  PRIORITY_WEIGHTS,
  getNextTokenForDepartment,
  recalculateDoctorQueue,
} = require('../services/etaService');
const { notifyUser } = require('../services/notificationService');
const { computeHospitalWorkload } = require('../services/workloadService');
const { emitWorkloadUpdate } = require('../services/socketService');

const router = express.Router();

router.use(authenticate, authorize('Receptionist', 'Admin'));

// GET /api/receptionist/patients/search?q=...
router.get('/patients/search', async (req, res, next) => {
  try {
    const q = (req.query.q || '').trim();
    if (!q) {
      const recent = await User.find({ role: 'Patient' })
        .select('-password')
        .sort({ createdAt: -1 })
        .limit(20)
        .lean();
      return res.json({ success: true, patients: recent });
    }

    const regex = new RegExp(q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');

    // Also match by tokenNumber
    const tokenMatches = await Appointment.find({ tokenNumber: regex })
      .select('patientId')
      .lean();
    const tokenPatientIds = tokenMatches.map((m) => m.patientId);

    const patients = await User.find({
      role: 'Patient',
      $or: [
        { fullName: regex },
        { email: regex },
        { phone: regex },
        { _id: { $in: tokenPatientIds } },
      ],
    })
      .select('-password')
      .limit(25)
      .lean();

    res.json({ success: true, patients });
  } catch (err) {
    next(err);
  }
});

// GET /api/receptionist/appointments?date=YYYY-MM-DD&status=...&search=...
router.get('/appointments', async (req, res, next) => {
  try {
    const date = req.query.date || getTodayDateStr();
    const filter = { appointmentDate: date };
    if (req.query.status && req.query.status !== 'All') {
      filter.status = req.query.status;
    }

    let appointments = await Appointment.find(filter)
      .populate('patientId', 'fullName email phone age gender isWalkIn')
      .populate({
        path: 'doctorId',
        populate: { path: 'userId', select: 'fullName' },
      })
      .populate('departmentId', 'name code floor')
      .sort({ priorityWeight: -1, tokenSequence: 1 })
      .lean();

    if (req.query.search) {
      const q = req.query.search.trim().toLowerCase();
      appointments = appointments.filter(
        (a) =>
          a.tokenNumber?.toLowerCase().includes(q) ||
          a.patientId?.fullName?.toLowerCase().includes(q) ||
          a.patientId?.phone?.toLowerCase().includes(q) ||
          a.patientId?.email?.toLowerCase().includes(q)
      );
    }

    res.json({ success: true, date, appointments });
  } catch (err) {
    next(err);
  }
});

// POST /api/receptionist/walk-in
router.post('/walk-in', validate(walkInSchema), async (req, res, next) => {
  try {
    const {
      patientId,
      fullName,
      email,
      phone,
      age,
      gender,
      departmentId,
      doctorId,
      priority,
      reasonForVisit,
    } = req.body;

    let patient = null;
    if (patientId) {
      patient = await User.findById(patientId);
    }

    if (!patient) {
      if (!fullName || !phone) {
        return res.status(400).json({
          success: false,
          message: 'Patient full name and phone number are required for walk-in registration.',
        });
      }
      const generatedEmail =
        email?.toLowerCase() ||
        `walkin.${Date.now()}.${Math.floor(Math.random() * 1000)}@queueless.local`;

      const existingEmail = email ? await User.findOne({ email: generatedEmail }) : null;
      if (existingEmail) {
        patient = existingEmail;
      } else {
        patient = await User.create({
          fullName,
          email: generatedEmail,
          phone,
          age: age ?? 30,
          gender: gender || 'Prefer not to say',
          password: 'WalkIn@Password123',
          role: 'Patient',
          isWalkIn: true,
        });
      }
    }

    const doctor = await DoctorProfile.findById(doctorId).populate('userId', 'fullName');
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Selected doctor not found.' });
    }

    const today = getTodayDateStr();
    const { tokenNumber, tokenSequence } = await getNextTokenForDepartment(departmentId, today);
    const now = new Date();

    const appointment = await Appointment.create({
      patientId: patient._id,
      doctorId,
      departmentId,
      appointmentDate: today,
      slotTime: 'WALK-IN',
      tokenNumber,
      tokenSequence,
      status: 'Waiting',
      priority: priority || 'Normal',
      priorityWeight: PRIORITY_WEIGHTS[priority] || 1,
      isWalkIn: true,
      reasonForVisit: reasonForVisit || 'Walk-In OPD Consultation',
      checkInTime: now,
      queueJoinedAt: now,
    });

    await recalculateDoctorQueue(doctorId, today, true);
    const workloadSnapshot = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workloadSnapshot);

    const populated = await Appointment.findById(appointment._id)
      .populate('patientId', 'fullName email phone age gender')
      .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'name code floor');

    await notifyUser({
      userId: patient._id,
      title: `Walk-In Token Issued (${tokenNumber})`,
      message: `Checked into live queue for ${doctor.userId.fullName} (Room ${doctor.roomNumber}). Estimated wait: ${populated.estimatedWaitMinutes} mins.`,
      type: 'check_in',
      sendEmailNotification: !patient.email.endsWith('.local'),
    });

    res.status(201).json({
      success: true,
      message: `Walk-in registered with token ${tokenNumber}`,
      appointment: populated,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/receptionist/appointments/:id/check-in
router.patch('/appointments/:id/check-in', async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id).populate(
      'doctorId',
      'roomNumber userId'
    );
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }

    if (!['Scheduled', 'Checked-In'].includes(appointment.status)) {
      return res.status(400).json({
        success: false,
        message: `Cannot check in an appointment with status "${appointment.status}".`,
      });
    }

    const sendDirectlyToQueue = req.body.toQueue !== false;
    const now = new Date();

    if (!appointment.checkInTime) appointment.checkInTime = now;
    if (sendDirectlyToQueue) {
      appointment.status = 'Waiting';
      if (!appointment.queueJoinedAt) appointment.queueJoinedAt = now;
    } else {
      appointment.status = 'Checked-In';
    }

    await appointment.save();

    await recalculateDoctorQueue(appointment.doctorId._id, appointment.appointmentDate, true);
    const workloadSnapshot = await computeHospitalWorkload(appointment.appointmentDate);
    emitWorkloadUpdate(workloadSnapshot);

    const updated = await Appointment.findById(appointment._id)
      .populate('patientId', 'fullName email phone age gender')
      .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'name code floor');

    await notifyUser({
      userId: updated.patientId._id,
      title: `Checked In — Token ${updated.tokenNumber}`,
      message: `Your appointment is verified. Current estimated wait: ${updated.estimatedWaitMinutes} mins (${updated.patientsAhead} ahead).`,
      type: 'check_in',
    });

    res.json({
      success: true,
      message: `Token ${updated.tokenNumber} is now ${updated.status}.`,
      appointment: updated,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/receptionist/appointments/:id/status
router.patch('/appointments/:id/status', async (req, res, next) => {
  try {
    const { status } = req.body;
    const allowed = ['Checked-In', 'Waiting', 'No-Show', 'Cancelled'];
    if (!allowed.includes(status)) {
      return res.status(400).json({
        success: false,
        message: `Invalid receptionist status transition. Allowed: ${allowed.join(', ')}`,
      });
    }

    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }

    appointment.status = status;
    if (status === 'Waiting' && !appointment.queueJoinedAt) {
      appointment.queueJoinedAt = new Date();
    }
    if (['No-Show', 'Cancelled'].includes(status)) {
      appointment.queuePosition = null;
      appointment.patientsAhead = 0;
      appointment.estimatedWaitMinutes = 0;
    }
    await appointment.save();

    await recalculateDoctorQueue(appointment.doctorId, appointment.appointmentDate, true);
    const workloadSnapshot = await computeHospitalWorkload(appointment.appointmentDate);
    emitWorkloadUpdate(workloadSnapshot);

    res.json({
      success: true,
      message: `Appointment ${appointment.tokenNumber} updated to ${status}.`,
      appointment,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
