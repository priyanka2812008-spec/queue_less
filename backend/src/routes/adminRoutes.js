const express = require('express');
const User = require('../models/User');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const WorkloadLog = require('../models/WorkloadLog');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const {
  reassignSchema,
  createDepartmentSchema,
  createDoctorSchema,
} = require('../validators/schemas');
const { getTodayDateStr } = require('../services/dateHelper');
const { computeHospitalWorkload, reassignAppointments } = require('../services/workloadService');
const { recalculateDoctorQueue } = require('../services/etaService');
const { emitDoctorStatus, emitWorkloadUpdate } = require('../services/socketService');

const router = express.Router();

router.use(authenticate, authorize('Admin'));

// GET /api/admin/workload
router.get('/workload', async (req, res, next) => {
  try {
    const date = req.query.date || getTodayDateStr();
    const [workload, logs, departments] = await Promise.all([
      computeHospitalWorkload(date),
      WorkloadLog.find()
        .populate('performedBy', 'fullName role')
        .populate('departmentId', 'name code')
        .populate({ path: 'fromDoctorId', populate: { path: 'userId', select: 'fullName' } })
        .populate({ path: 'toDoctorId', populate: { path: 'userId', select: 'fullName' } })
        .sort({ createdAt: -1 })
        .limit(15)
        .lean(),
      Department.find().sort({ name: 1 }).lean(),
    ]);

    res.json({
      success: true,
      ...workload,
      logs,
      departments,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/optimize/reassign
router.post('/optimize/reassign', validate(reassignSchema), async (req, res, next) => {
  try {
    const { appointmentIds, toDoctorId } = req.body;
    const result = await reassignAppointments({
      appointmentIds,
      toDoctorId,
      performedByUserId: req.user._id,
      actionType: 'WORKLOAD_REASSIGNMENT',
    });

    res.json({
      success: true,
      message: `Successfully reassigned ${result.reassignedCount} patient(s).`,
      ...result,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/optimize/auto-balance
router.post('/optimize/auto-balance', async (req, res, next) => {
  try {
    const date = req.body.date || getTodayDateStr();
    const workload = await computeHospitalWorkload(date);

    if (workload.recommendations.length === 0) {
      return res.json({
        success: true,
        message: 'All departments are already balanced. No optimization moves needed.',
        movesExecuted: 0,
        workload,
      });
    }

    let movesExecuted = 0;
    for (const rec of workload.recommendations) {
      const ids = rec.suggestedAppointments.map((a) => a._id);
      if (ids.length > 0) {
        await reassignAppointments({
          appointmentIds: ids,
          toDoctorId: rec.toDoctor.doctorId,
          performedByUserId: req.user._id,
          actionType: 'AUTO_OPTIMIZE',
        });
        movesExecuted += ids.length;
      }
    }

    const updatedWorkload = await computeHospitalWorkload(date);
    res.json({
      success: true,
      message: `Auto-balanced queues across departments (${movesExecuted} patient(s) optimized).`,
      movesExecuted,
      workload: updatedWorkload,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/departments
router.post('/departments', validate(createDepartmentSchema), async (req, res, next) => {
  try {
    const dept = await Department.create(req.body);
    res.status(201).json({
      success: true,
      message: `Department ${dept.name} (${dept.code}) created.`,
      department: dept,
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/admin/doctors
router.post('/doctors', validate(createDoctorSchema), async (req, res, next) => {
  try {
    const {
      fullName,
      email,
      phone,
      password,
      departmentId,
      specialization,
      qualification,
      roomNumber,
      avgConsultMinutes,
      slotDurationMinutes,
    } = req.body;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'A user with this email already exists.',
      });
    }

    const user = await User.create({
      fullName,
      email: email.toLowerCase(),
      phone,
      password,
      role: 'Doctor',
    });

    const doctorProfile = await DoctorProfile.create({
      userId: user._id,
      departmentId,
      specialization,
      qualification,
      roomNumber,
      avgConsultMinutes,
      slotDurationMinutes,
      status: 'Available',
    });

    const populated = await DoctorProfile.findById(doctorProfile._id)
      .populate('userId', 'fullName email phone')
      .populate('departmentId', 'name code floor');

    const workload = await computeHospitalWorkload(getTodayDateStr());
    emitWorkloadUpdate(workload);

    res.status(201).json({
      success: true,
      message: `${fullName} added to hospital roster.`,
      doctor: populated,
    });
  } catch (err) {
    next(err);
  }
});

// PATCH /api/admin/doctors/:id
router.patch('/doctors/:id', async (req, res, next) => {
  try {
    const doctor = await DoctorProfile.findById(req.params.id);
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found.' });
    }

    const { status, avgConsultMinutes, roomNumber } = req.body;
    if (status) doctor.status = status;
    if (avgConsultMinutes) doctor.avgConsultMinutes = Number(avgConsultMinutes);
    if (roomNumber) doctor.roomNumber = roomNumber;
    await doctor.save();

    const today = getTodayDateStr();
    await recalculateDoctorQueue(doctor._id, today, true);
    emitDoctorStatus({
      doctorId: doctor._id,
      departmentId: doctor.departmentId,
      status: doctor.status,
      avgConsultMinutes: doctor.avgConsultMinutes,
    });

    const workload = await computeHospitalWorkload(today);
    emitWorkloadUpdate(workload);

    res.json({
      success: true,
      message: 'Doctor configuration updated.',
      doctor,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
