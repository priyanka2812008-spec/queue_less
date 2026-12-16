const express = require('express');
const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const WorkloadLog = require('../models/WorkloadLog');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { emergencyRegisterSchema } = require('../validators/schemas');
const { getTodayDateStr } = require('../services/dateHelper');
const {
  PRIORITY_WEIGHTS,
  getNextTokenForDepartment,
  recalculateDoctorQueue,
} = require('../services/etaService');
const { notifyUser } = require('../services/notificationService');
const { computeHospitalWorkload } = require('../services/workloadService');
const {
  emitDoctorStatus,
  emitEmergencyAlert,
  emitWorkloadUpdate,
} = require('../services/socketService');

const router = express.Router();

router.use(authenticate, authorize('Emergency Staff', 'Admin'));

// GET /api/emergency/overview
router.get('/overview', async (req, res, next) => {
  try {
    const today = getTodayDateStr();
    const [emergencyCases, workload] = await Promise.all([
      Appointment.find({
        appointmentDate: today,
        priority: { $in: ['Emergency', 'Urgent'] },
      })
        .populate('patientId', 'fullName phone age gender')
        .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
        .populate('departmentId', 'name code floor')
        .sort({ priorityWeight: -1, createdAt: -1 })
        .lean(),
      computeHospitalWorkload(today),
    ]);

    res.json({
      success: true,
      date: today,
      emergencyCases,
      doctors: workload.doctors,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/emergency/triage
router.post('/triage', validate(emergencyRegisterSchema), async (req, res, next) => {
  try {
    const {
      patientId,
      fullName,
      phone,
      age,
      gender,
      departmentId,
      doctorId,
      triageLevel,
      emergencyNotes,
      immediateOverride,
    } = req.body;

    let patient = patientId ? await User.findById(patientId) : null;
    if (!patient) {
      if (!fullName || !phone) {
        return res.status(400).json({
          success: false,
          message: 'Patient name and phone are required for emergency triage.',
        });
      }
      patient = await User.create({
        fullName,
        email: `emergency.${Date.now()}.${Math.floor(Math.random() * 1000)}@queueless.local`,
        phone,
        age: age ?? 35,
        gender: gender || 'Prefer not to say',
        password: 'Emergency@Password123',
        role: 'Patient',
        isWalkIn: true,
      });
    }

    const doctor = await DoctorProfile.findById(doctorId)
      .populate('userId', 'fullName')
      .populate('departmentId', 'name code');

    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Target doctor not found.' });
    }

    const today = getTodayDateStr();
    const { tokenNumber, tokenSequence } = await getNextTokenForDepartment(departmentId, today);
    const now = new Date();

    const appointment = await Appointment.create({
      patientId: patient._id,
      doctorId,
      departmentId,
      appointmentDate: today,
      slotTime: 'EMERGENCY',
      tokenNumber: `EMG-${tokenNumber}`,
      tokenSequence,
      status: 'Waiting',
      priority: 'Emergency',
      priorityWeight: PRIORITY_WEIGHTS.Emergency,
      isWalkIn: true,
      triageLevel,
      emergencyNotes,
      reasonForVisit: `EMERGENCY (${triageLevel}): ${emergencyNotes}`,
      checkInTime: now,
      queueJoinedAt: now,
    });

    if (immediateOverride) {
      doctor.status = 'Emergency';
      await doctor.save();
      emitDoctorStatus({
        doctorId: doctor._id,
        departmentId: doctor.departmentId._id || doctor.departmentId,
        status: 'Emergency',
        avgConsultMinutes: doctor.avgConsultMinutes,
      });
    }

    const queueState = await recalculateDoctorQueue(doctorId, today, true);

    // Notify waiting patients on this doctor's queue about emergency delay
    const waitingPatients = await Appointment.find({
      doctorId,
      appointmentDate: today,
      status: 'Waiting',
      _id: { $ne: appointment._id },
    }).select('patientId tokenNumber estimatedWaitMinutes');

    for (const wp of waitingPatients) {
      await notifyUser({
        userId: wp.patientId,
        title: 'Queue Delay — Emergency Priority Case',
        message: `${doctor.userId.fullName} is attending an emergency triage case. Updated estimated wait for ${wp.tokenNumber}: ${wp.estimatedWaitMinutes} mins.`,
        type: 'emergency_alert',
      });
    }

    // Notify assigned doctor
    await notifyUser({
      userId: doctor.userId._id,
      title: `EMERGENCY TRIAGE (${triageLevel}) — ${appointment.tokenNumber}`,
      message: `${patient.fullName} prioritized to front of your queue. Notes: ${emergencyNotes}`,
      type: 'emergency_alert',
    });

    await WorkloadLog.create({
      actionType: 'EMERGENCY_OVERRIDE',
      performedBy: req.user._id,
      departmentId,
      toDoctorId: doctor._id,
      appointmentIds: [appointment._id],
      estimatedMinutesSaved: 0,
      summary: `Emergency (${triageLevel}) case ${appointment.tokenNumber} prioritized to ${doctor.userId.fullName}.`,
    });

    const populated = await Appointment.findById(appointment._id)
      .populate('patientId', 'fullName phone age gender')
      .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
      .populate('departmentId', 'name code floor');

    emitEmergencyAlert({
      appointment: populated,
      doctorName: doctor.userId.fullName,
      triageLevel,
      timestamp: new Date().toISOString(),
    });

    const workload = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workload);

    res.status(201).json({
      success: true,
      message: `Emergency token ${appointment.tokenNumber} placed at front of ${doctor.userId.fullName}'s queue.`,
      appointment: populated,
      queueSummary: queueState?.summary,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/emergency/:id/resolve
router.patch('/:id/resolve', async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Emergency case not found.' });
    }

    appointment.status = 'Completed';
    appointment.consultEndTime = new Date();
    appointment.queuePosition = null;
    appointment.patientsAhead = 0;
    appointment.estimatedWaitMinutes = 0;
    await appointment.save();

    const doctor = await DoctorProfile.findById(appointment.doctorId);
    if (doctor && doctor.status === 'Emergency') {
      doctor.status = 'Available';
      doctor.activeConsultStartedAt = null;
      await doctor.save();
      emitDoctorStatus({
        doctorId: doctor._id,
        departmentId: doctor.departmentId,
        status: 'Available',
        avgConsultMinutes: doctor.avgConsultMinutes,
      });
    }

    await recalculateDoctorQueue(appointment.doctorId, appointment.appointmentDate, true);
    const workload = await computeHospitalWorkload(appointment.appointmentDate);
    emitWorkloadUpdate(workload);

    res.json({
      success: true,
      message: `Emergency case ${appointment.tokenNumber} resolved.`,
      appointment,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
