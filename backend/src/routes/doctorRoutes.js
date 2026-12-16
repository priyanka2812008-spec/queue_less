const express = require('express');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { doctorStatusSchema } = require('../validators/schemas');
const { getTodayDateStr } = require('../services/dateHelper');
const { recalculateDoctorQueue } = require('../services/etaService');
const { notifyUser } = require('../services/notificationService');
const { emitDoctorStatus, emitWorkloadUpdate } = require('../services/socketService');
const { computeHospitalWorkload } = require('../services/workloadService');

const router = express.Router();

router.use(authenticate, authorize('Doctor', 'Admin'));

async function resolveDoctorProfile(req) {
  if (req.user.role === 'Admin' && req.query.doctorId) {
    return DoctorProfile.findById(req.query.doctorId)
      .populate('userId', 'fullName email')
      .populate('departmentId', 'name code floor');
  }
  return DoctorProfile.findOne({ userId: req.user._id })
    .populate('userId', 'fullName email')
    .populate('departmentId', 'name code floor');
}

// GET /api/doctor/dashboard
router.get('/dashboard', async (req, res, next) => {
  try {
    const doctor = await resolveDoctorProfile(req);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found.' });
    }

    const today = getTodayDateStr();
    const appointments = await Appointment.find({
      doctorId: doctor._id,
      appointmentDate: today,
    })
      .populate('patientId', 'fullName phone age gender email')
      .sort({ priorityWeight: -1, queuePosition: 1, tokenSequence: 1 })
      .lean();

    const currentPatient = appointments.find((a) => a.status === 'In Consultation') || null;
    const waitingQueue = appointments.filter(
      (a) => a.status === 'Waiting' || a.status === 'Checked-In'
    );
    const scheduled = appointments.filter((a) => a.status === 'Scheduled');
    const completedToday = appointments.filter((a) => a.status === 'Completed');

    res.json({
      success: true,
      date: today,
      doctor,
      currentPatient,
      waitingQueue,
      scheduled,
      completedToday,
      stats: {
        waitingCount: waitingQueue.length,
        scheduledCount: scheduled.length,
        completedCount: completedToday.length,
        avgConsultMinutes: doctor.avgConsultMinutes,
      },
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/doctor/status
router.patch('/status', validate(doctorStatusSchema), async (req, res, next) => {
  try {
    const doctor = await resolveDoctorProfile(req);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found.' });
    }

    doctor.status = req.body.status;
    if (req.body.breakBufferMinutes !== undefined) {
      doctor.breakBufferMinutes = req.body.breakBufferMinutes;
    }
    await doctor.save();

    const today = getTodayDateStr();
    await recalculateDoctorQueue(doctor._id, today, true);

    emitDoctorStatus({
      doctorId: doctor._id,
      departmentId: doctor.departmentId._id || doctor.departmentId,
      status: doctor.status,
      avgConsultMinutes: doctor.avgConsultMinutes,
    });

    const workload = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workload);

    res.json({
      success: true,
      message: `Status updated to ${doctor.status}`,
      doctor,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/doctor/call-next
router.post('/call-next', async (req, res, next) => {
  try {
    const doctor = await resolveDoctorProfile(req);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found.' });
    }

    const today = getTodayDateStr();
    const now = new Date();

    // If a patient is currently In Consultation, complete them first if requested or block
    const existingConsult = await Appointment.findOne({
      doctorId: doctor._id,
      appointmentDate: today,
      status: 'In Consultation',
    });

    if (existingConsult) {
      const startTime = existingConsult.consultStartTime || doctor.activeConsultStartedAt || now;
      const duration = Math.max(1, Math.round((now.getTime() - new Date(startTime).getTime()) / 60000));
      existingConsult.status = 'Completed';
      existingConsult.consultEndTime = now;
      existingConsult.actualDurationMinutes = duration;
      existingConsult.queuePosition = null;
      existingConsult.patientsAhead = 0;
      existingConsult.estimatedWaitMinutes = 0;
      await existingConsult.save();

      // Dynamic average calibration (EMA)
      const calibrated = Math.min(
        45,
        Math.max(3, Math.round(doctor.avgConsultMinutes * 0.7 + duration * 0.3))
      );
      doctor.avgConsultMinutes = calibrated;
      doctor.completedConsultationsCount += 1;
    }

    const candidates = await Appointment.find({
      doctorId: doctor._id,
      appointmentDate: today,
      status: { $in: ['Waiting', 'Checked-In'] },
    }).sort({ priorityWeight: -1, queuePosition: 1, tokenSequence: 1 });

    if (candidates.length === 0) {
      doctor.status = 'Available';
      doctor.activeConsultStartedAt = null;
      await doctor.save();
      await recalculateDoctorQueue(doctor._id, today, true);
      return res.json({
        success: true,
        message: 'Queue is clear. No waiting patients remaining.',
        currentPatient: null,
        doctor,
      });
    }

    const nextPatient = candidates[0];
    nextPatient.status = 'In Consultation';
    nextPatient.consultStartTime = now;
    nextPatient.queuePosition = 0;
    nextPatient.patientsAhead = 0;
    nextPatient.estimatedWaitMinutes = 0;
    await nextPatient.save();

    doctor.status = nextPatient.priority === 'Emergency' ? 'Emergency' : 'In Consultation';
    doctor.activeConsultStartedAt = now;
    await doctor.save();

    await recalculateDoctorQueue(doctor._id, today, true);
    emitDoctorStatus({
      doctorId: doctor._id,
      departmentId: doctor.departmentId._id || doctor.departmentId,
      status: doctor.status,
      avgConsultMinutes: doctor.avgConsultMinutes,
    });

    const workload = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workload);

    const populatedNext = await Appointment.findById(nextPatient._id).populate(
      'patientId',
      'fullName phone age gender email'
    );

    await notifyUser({
      userId: nextPatient.patientId,
      title: `Your Turn Now! Token ${nextPatient.tokenNumber}`,
      message: `Please proceed to Room ${doctor.roomNumber} for your consultation with ${doctor.userId.fullName}.`,
      type: 'consultation_ready',
      sendEmailNotification: true,
    });

    res.json({
      success: true,
      message: `Called token ${nextPatient.tokenNumber}`,
      currentPatient: populatedNext,
      doctor,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/doctor/complete-current
router.post('/complete-current', async (req, res, next) => {
  try {
    const doctor = await resolveDoctorProfile(req);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor profile not found.' });
    }

    const today = getTodayDateStr();
    const current = await Appointment.findOne({
      doctorId: doctor._id,
      appointmentDate: today,
      status: 'In Consultation',
    });

    if (!current) {
      return res.status(400).json({
        success: false,
        message: 'No active consultation to complete.',
      });
    }

    const now = new Date();
    const startTime = current.consultStartTime || doctor.activeConsultStartedAt || now;
    const duration = Math.max(1, Math.round((now.getTime() - new Date(startTime).getTime()) / 60000));

    current.status = 'Completed';
    current.consultEndTime = now;
    current.actualDurationMinutes = duration;
    current.queuePosition = null;
    current.patientsAhead = 0;
    current.estimatedWaitMinutes = 0;
    if (req.body.notes) current.notes = req.body.notes;
    await current.save();

    const calibrated = Math.min(
      45,
      Math.max(3, Math.round(doctor.avgConsultMinutes * 0.7 + duration * 0.3))
    );
    doctor.avgConsultMinutes = calibrated;
    doctor.completedConsultationsCount += 1;
    doctor.status = 'Available';
    doctor.activeConsultStartedAt = null;
    await doctor.save();

    await recalculateDoctorQueue(doctor._id, today, true);
    emitDoctorStatus({
      doctorId: doctor._id,
      departmentId: doctor.departmentId._id || doctor.departmentId,
      status: doctor.status,
      avgConsultMinutes: doctor.avgConsultMinutes,
    });

    const workload = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workload);

    res.json({
      success: true,
      message: `Completed consultation ${current.tokenNumber} (${duration} min). Calibrated avg: ${calibrated} min.`,
      completedAppointment: current,
      doctor,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/doctor/appointments/:id/no-show
router.patch('/appointments/:id/no-show', async (req, res, next) => {
  try {
    const doctor = await resolveDoctorProfile(req);
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }
    if (doctor && String(appointment.doctorId) !== String(doctor._id) && req.user.role !== 'Admin') {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    appointment.status = 'No-Show';
    appointment.queuePosition = null;
    appointment.patientsAhead = 0;
    appointment.estimatedWaitMinutes = 0;
    await appointment.save();

    await recalculateDoctorQueue(appointment.doctorId, appointment.appointmentDate, true);
    const workload = await computeHospitalWorkload(appointment.appointmentDate);
    emitWorkloadUpdate(workload);

    res.json({
      success: true,
      message: `Marked ${appointment.tokenNumber} as No-Show.`,
      appointment,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
