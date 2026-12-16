const express = require('express');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const validate = require('../middleware/validate');
const { authenticate, authorize } = require('../middleware/auth');
const { bookAppointmentSchema, rescheduleAppointmentSchema } = require('../validators/schemas');
const { generateTimeSlots, getTodayDateStr } = require('../services/dateHelper');
const { getNextTokenForDepartment, recalculateDoctorQueue } = require('../services/etaService');
const { notifyUser } = require('../services/notificationService');

const router = express.Router();

// GET /api/appointments/departments
router.get('/departments', async (req, res, next) => {
  try {
    const departments = await Department.find({ isActive: true }).sort({ name: 1 }).lean();
    res.json({ success: true, departments });
  } catch (err) {
    next(err);
  }
});

// GET /api/appointments/doctors
router.get('/doctors', async (req, res, next) => {
  try {
    const filter = {};
    if (req.query.departmentId) {
      filter.departmentId = req.query.departmentId;
    }

    const doctors = await DoctorProfile.find(filter)
      .populate('userId', 'fullName email phone')
      .populate('departmentId', 'name code floor')
      .lean();

    const today = getTodayDateStr();
    const todayCounts = await Appointment.aggregate([
      {
        $match: {
          appointmentDate: today,
          status: { $in: ['Waiting', 'Checked-In', 'In Consultation'] },
        },
      },
      {
        $group: {
          _id: '$doctorId',
          activeCount: { $sum: 1 },
        },
      },
    ]);

    const countMap = new Map(todayCounts.map((c) => [String(c._id), c.activeCount]));

    const enriched = doctors.map((d) => ({
      ...d,
      activeQueueCount: countMap.get(String(d._id)) || 0,
    }));

    res.json({ success: true, doctors: enriched });
  } catch (err) {
    next(err);
  }
});

// GET /api/appointments/slots?doctorId=...&date=YYYY-MM-DD
router.get('/slots', async (req, res, next) => {
  try {
    const { doctorId, date } = req.query;
    if (!doctorId || !date) {
      return res.status(400).json({
        success: false,
        message: 'doctorId and date query parameters are required.',
      });
    }

    const doctor = await DoctorProfile.findById(doctorId).lean();
    if (!doctor) {
      return res.status(404).json({ success: false, message: 'Doctor not found.' });
    }

    const allSlots = generateTimeSlots(
      doctor.workingHours?.start || '09:00',
      doctor.workingHours?.end || '17:00',
      doctor.slotDurationMinutes || 15
    );

    const booked = await Appointment.find({
      doctorId,
      appointmentDate: date,
      status: { $nin: ['Cancelled', 'Rescheduled', 'No-Show'] },
    })
      .select('slotTime')
      .lean();

    const bookedSet = new Set(booked.map((b) => b.slotTime));

    const now = new Date();
    const todayStr = getTodayDateStr();
    const currentMinutes = now.getHours() * 60 + now.getMinutes();

    const slots = allSlots.map((time) => {
      const [h, m] = time.split(':').map(Number);
      const slotMinutes = h * 60 + m;
      const isPast = date === todayStr && slotMinutes < currentMinutes - 15;
      const isBooked = bookedSet.has(time);

      return {
        time,
        available: !isBooked && !isPast,
        reason: isBooked ? 'Booked' : isPast ? 'Past' : 'Available',
      };
    });

    res.json({ success: true, slots });
  } catch (err) {
    next(err);
  }
});

// GET /api/appointments/my
router.get('/my', authenticate, async (req, res, next) => {
  try {
    const appointments = await Appointment.find({ patientId: req.user._id })
      .populate({
        path: 'doctorId',
        populate: { path: 'userId', select: 'fullName email' },
      })
      .populate('departmentId', 'name code floor')
      .sort({ appointmentDate: -1, createdAt: -1 })
      .lean();

    // Attach current serving token for each active doctor today
    const today = getTodayDateStr();
    const activeDocIds = [
      ...new Set(
        appointments
          .filter((a) => a.appointmentDate === today && ['Scheduled', 'Checked-In', 'Waiting', 'In Consultation'].includes(a.status))
          .map((a) => String(a.doctorId?._id))
      ),
    ];

    const currentConsults = await Appointment.find({
      doctorId: { $in: activeDocIds },
      appointmentDate: today,
      status: 'In Consultation',
    })
      .select('doctorId tokenNumber')
      .lean();

    const currentTokenMap = new Map(
      currentConsults.map((c) => [String(c.doctorId), c.tokenNumber])
    );

    const enriched = appointments.map((a) => ({
      ...a,
      currentServingToken: currentTokenMap.get(String(a.doctorId?._id)) || null,
    }));

    res.json({ success: true, appointments: enriched });
  } catch (err) {
    next(err);
  }
});

// POST /api/appointments (Book appointment)
router.post(
  '/',
  authenticate,
  authorize('Patient', 'Receptionist', 'Admin'),
  validate(bookAppointmentSchema),
  async (req, res, next) => {
    try {
      const { departmentId, doctorId, appointmentDate, slotTime, reasonForVisit } = req.body;
      const patientId = req.user.role === 'Patient' ? req.user._id : req.body.patientId || req.user._id;

      const doctor = await DoctorProfile.findById(doctorId).populate('userId', 'fullName');
      if (!doctor) {
        return res.status(404).json({ success: false, message: 'Selected doctor not found.' });
      }

      if (String(doctor.departmentId) !== String(departmentId)) {
        return res.status(400).json({
          success: false,
          message: 'Doctor does not belong to the selected department.',
        });
      }

      const conflict = await Appointment.findOne({
        doctorId,
        appointmentDate,
        slotTime,
        status: { $nin: ['Cancelled', 'Rescheduled', 'No-Show'] },
      });

      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'This time slot was just booked. Please select another available slot.',
        });
      }

      const { tokenNumber, tokenSequence } = await getNextTokenForDepartment(
        departmentId,
        appointmentDate
      );

      const appointment = await Appointment.create({
        patientId,
        doctorId,
        departmentId,
        appointmentDate,
        slotTime,
        tokenNumber,
        tokenSequence,
        status: 'Scheduled',
        priority: 'Normal',
        priorityWeight: 1,
        reasonForVisit: reasonForVisit || 'General OPD Consultation',
      });

      await recalculateDoctorQueue(doctorId, appointmentDate, true);

      const populated = await Appointment.findById(appointment._id)
        .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
        .populate('departmentId', 'name code floor');

      await notifyUser({
        userId: patientId,
        title: `Appointment Confirmed (${tokenNumber})`,
        message: `Booked with ${doctor.userId.fullName} on ${appointmentDate} at ${slotTime}. Please check in at reception 15 mins prior.`,
        type: 'appointment_confirmed',
        metadata: { appointmentId: appointment._id, tokenNumber },
        sendEmailNotification: true,
      });

      res.status(201).json({
        success: true,
        message: 'Appointment booked successfully.',
        appointment: populated,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/appointments/:id/reschedule
router.patch(
  '/:id/reschedule',
  authenticate,
  validate(rescheduleAppointmentSchema),
  async (req, res, next) => {
    try {
      const appointment = await Appointment.findById(req.params.id);
      if (!appointment) {
        return res.status(404).json({ success: false, message: 'Appointment not found.' });
      }

      if (
        req.user.role === 'Patient' &&
        String(appointment.patientId) !== String(req.user._id)
      ) {
        return res.status(403).json({ success: false, message: 'Not authorized.' });
      }

      if (!['Scheduled', 'Checked-In', 'Waiting'].includes(appointment.status)) {
        return res.status(400).json({
          success: false,
          message: `Cannot reschedule an appointment in "${appointment.status}" status.`,
        });
      }

      const { appointmentDate, slotTime, doctorId } = req.body;
      const targetDoctorId = doctorId || appointment.doctorId;

      const conflict = await Appointment.findOne({
        _id: { $ne: appointment._id },
        doctorId: targetDoctorId,
        appointmentDate,
        slotTime,
        status: { $nin: ['Cancelled', 'Rescheduled', 'No-Show'] },
      });

      if (conflict) {
        return res.status(409).json({
          success: false,
          message: 'Target slot is already booked.',
        });
      }

      const oldDoctorId = appointment.doctorId;
      const oldDate = appointment.appointmentDate;

      appointment.rescheduledFrom = {
        date: appointment.appointmentDate,
        slotTime: appointment.slotTime,
      };
      appointment.appointmentDate = appointmentDate;
      appointment.slotTime = slotTime;
      appointment.doctorId = targetDoctorId;
      appointment.status = 'Scheduled';
      appointment.checkInTime = null;
      appointment.queueJoinedAt = null;

      // Regenerate token if date changed
      if (oldDate !== appointmentDate) {
        const { tokenNumber, tokenSequence } = await getNextTokenForDepartment(
          appointment.departmentId,
          appointmentDate
        );
        appointment.tokenNumber = tokenNumber;
        appointment.tokenSequence = tokenSequence;
      }

      await appointment.save();

      await recalculateDoctorQueue(oldDoctorId, oldDate, true);
      await recalculateDoctorQueue(targetDoctorId, appointmentDate, true);

      const populated = await Appointment.findById(appointment._id)
        .populate({ path: 'doctorId', populate: { path: 'userId', select: 'fullName' } })
        .populate('departmentId', 'name code floor');

      await notifyUser({
        userId: appointment.patientId,
        title: `Appointment Rescheduled (${appointment.tokenNumber})`,
        message: `Your appointment is rescheduled to ${appointmentDate} at ${slotTime}.`,
        type: 'appointment_rescheduled',
        sendEmailNotification: true,
      });

      res.json({
        success: true,
        message: 'Appointment rescheduled successfully.',
        appointment: populated,
      });
    } catch (err) {
      next(err);
    }
  }
);

// PATCH /api/appointments/:id/cancel
router.patch('/:id/cancel', authenticate, async (req, res, next) => {
  try {
    const appointment = await Appointment.findById(req.params.id);
    if (!appointment) {
      return res.status(404).json({ success: false, message: 'Appointment not found.' });
    }

    if (
      req.user.role === 'Patient' &&
      String(appointment.patientId) !== String(req.user._id)
    ) {
      return res.status(403).json({ success: false, message: 'Not authorized.' });
    }

    if (['Completed', 'Cancelled', 'No-Show'].includes(appointment.status)) {
      return res.status(400).json({
        success: false,
        message: `Appointment is already ${appointment.status}.`,
      });
    }

    appointment.status = 'Cancelled';
    appointment.queuePosition = null;
    appointment.patientsAhead = 0;
    appointment.estimatedWaitMinutes = 0;
    await appointment.save();

    await recalculateDoctorQueue(appointment.doctorId, appointment.appointmentDate, true);

    await notifyUser({
      userId: appointment.patientId,
      title: `Appointment Cancelled (${appointment.tokenNumber})`,
      message: `Your appointment ${appointment.tokenNumber} on ${appointment.appointmentDate} has been cancelled.`,
      type: 'appointment_cancelled',
      sendEmailNotification: true,
    });

    res.json({
      success: true,
      message: 'Appointment cancelled successfully.',
      appointment,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
