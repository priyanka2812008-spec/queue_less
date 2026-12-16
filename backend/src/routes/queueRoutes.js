const express = require('express');
const Appointment = require('../models/Appointment');
const DoctorProfile = require('../models/DoctorProfile');
const { authenticate } = require('../middleware/auth');
const { getTodayDateStr } = require('../services/dateHelper');

const router = express.Router();

// GET /api/queue/live
router.get('/live', async (req, res, next) => {
  try {
    const date = req.query.date || getTodayDateStr();
    const doctorFilter = {};
    if (req.query.departmentId) doctorFilter.departmentId = req.query.departmentId;
    if (req.query.doctorId) doctorFilter._id = req.query.doctorId;

    const doctors = await DoctorProfile.find(doctorFilter)
      .populate('userId', 'fullName')
      .populate('departmentId', 'name code floor')
      .lean();

    const doctorIds = doctors.map((d) => d._id);
    const activeAppointments = await Appointment.find({
      doctorId: { $in: doctorIds },
      appointmentDate: date,
      status: { $in: ['In Consultation', 'Waiting', 'Checked-In', 'Scheduled'] },
    })
      .populate('patientId', 'fullName age gender')
      .sort({ priorityWeight: -1, queuePosition: 1, tokenSequence: 1 })
      .lean();

    const queues = doctors.map((doc) => {
      const docAppts = activeAppointments.filter(
        (a) => String(a.doctorId) === String(doc._id)
      );
      const current = docAppts.find((a) => a.status === 'In Consultation') || null;
      const waiting = docAppts.filter((a) => a.status === 'Waiting' || a.status === 'Checked-In');
      const scheduled = docAppts.filter((a) => a.status === 'Scheduled');

      return {
        doctor: {
          _id: doc._id,
          name: doc.userId?.fullName || 'Doctor',
          department: doc.departmentId,
          specialization: doc.specialization,
          roomNumber: doc.roomNumber,
          status: doc.status,
          avgConsultMinutes: doc.avgConsultMinutes,
        },
        currentToken: current ? current.tokenNumber : null,
        currentAppointment: current,
        waitingQueue: waiting,
        scheduledCount: scheduled.length,
        totalWaiting: waiting.length,
        maxEstimatedWait:
          waiting.length > 0 ? waiting[waiting.length - 1].estimatedWaitMinutes : 0,
      };
    });

    res.json({ success: true, date, queues });
  } catch (err) {
    next(err);
  }
});

// GET /api/queue/patient-live
router.get('/patient-live', authenticate, async (req, res, next) => {
  try {
    const today = getTodayDateStr();

    // Prioritize today's active queue entry, otherwise next upcoming scheduled appointment
    let active = await Appointment.findOne({
      patientId: req.user._id,
      appointmentDate: today,
      status: { $in: ['In Consultation', 'Waiting', 'Checked-In', 'Scheduled'] },
    })
      .populate({
        path: 'doctorId',
        populate: { path: 'userId', select: 'fullName' },
      })
      .populate('departmentId', 'name code floor')
      .sort({ priorityWeight: -1, createdAt: 1 })
      .lean();

    if (!active) {
      active = await Appointment.findOne({
        patientId: req.user._id,
        appointmentDate: { $gte: today },
        status: { $in: ['Scheduled', 'Checked-In', 'Waiting', 'In Consultation'] },
      })
        .populate({
          path: 'doctorId',
          populate: { path: 'userId', select: 'fullName' },
        })
        .populate('departmentId', 'name code floor')
        .sort({ appointmentDate: 1, slotTime: 1 })
        .lean();
    }

    if (!active) {
      return res.json({ success: true, activeAppointment: null });
    }

    const currentConsult = await Appointment.findOne({
      doctorId: active.doctorId._id,
      appointmentDate: active.appointmentDate,
      status: 'In Consultation',
    })
      .select('tokenNumber')
      .lean();

    const doctorWaitingList = await Appointment.find({
      doctorId: active.doctorId._id,
      appointmentDate: active.appointmentDate,
      status: { $in: ['In Consultation', 'Waiting', 'Checked-In'] },
    })
      .select('tokenNumber status queuePosition estimatedWaitMinutes priority')
      .sort({ queuePosition: 1, tokenSequence: 1 })
      .lean();

    res.json({
      success: true,
      activeAppointment: {
        ...active,
        currentToken: currentConsult?.tokenNumber || null,
        doctorName: active.doctorId?.userId?.fullName || 'Doctor',
        doctorStatus: active.doctorId?.status || 'Available',
        roomNumber: active.doctorId?.roomNumber || '',
        avgConsultMinutes: active.doctorId?.avgConsultMinutes || 8,
        departmentName: active.departmentId?.name || '',
        departmentCode: active.departmentId?.code || '',
        floor: active.departmentId?.floor || '',
        liveBoard: doctorWaitingList,
      },
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
