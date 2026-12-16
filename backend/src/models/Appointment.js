const mongoose = require('mongoose');

const APPOINTMENT_STATUSES = [
  'Scheduled',
  'Checked-In',
  'Waiting',
  'In Consultation',
  'Completed',
  'Cancelled',
  'Rescheduled',
  'No-Show',
];

const PRIORITIES = ['Normal', 'Urgent', 'Emergency'];

const appointmentSchema = new mongoose.Schema(
  {
    patientId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    doctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      required: true,
      index: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    appointmentDate: {
      type: String, // YYYY-MM-DD
      required: true,
      index: true,
    },
    slotTime: {
      type: String, // HH:mm or 'WALK-IN' / 'EMERGENCY'
      required: true,
    },
    tokenNumber: {
      type: String,
      required: true,
      index: true,
    },
    tokenSequence: {
      type: Number,
      required: true,
    },
    status: {
      type: String,
      enum: APPOINTMENT_STATUSES,
      default: 'Scheduled',
      index: true,
    },
    priority: {
      type: String,
      enum: PRIORITIES,
      default: 'Normal',
      index: true,
    },
    priorityWeight: {
      type: Number,
      default: 1, // Normal=1, Urgent=2, Emergency=3
    },
    isWalkIn: {
      type: Boolean,
      default: false,
    },
    reasonForVisit: {
      type: String,
      default: 'General OPD Consultation',
      maxlength: 300,
    },
    emergencyNotes: {
      type: String,
      default: '',
    },
    triageLevel: {
      type: String,
      enum: ['None', 'Critical', 'High', 'Moderate'],
      default: 'None',
    },
    checkInTime: {
      type: Date,
      default: null,
    },
    queueJoinedAt: {
      type: Date,
      default: null,
    },
    consultStartTime: {
      type: Date,
      default: null,
    },
    consultEndTime: {
      type: Date,
      default: null,
    },
    actualDurationMinutes: {
      type: Number,
      default: null,
    },
    queuePosition: {
      type: Number,
      default: null,
    },
    patientsAhead: {
      type: Number,
      default: 0,
    },
    estimatedWaitMinutes: {
      type: Number,
      default: 0,
    },
    reassignedFromDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      default: null,
    },
    rescheduledFrom: {
      date: String,
      slotTime: String,
    },
    notes: {
      type: String,
      default: '',
    },
  },
  { timestamps: true }
);

appointmentSchema.index({ departmentId: 1, appointmentDate: 1, tokenSequence: 1 });
appointmentSchema.index({ doctorId: 1, appointmentDate: 1, status: 1 });

module.exports = mongoose.model('Appointment', appointmentSchema);
module.exports.APPOINTMENT_STATUSES = APPOINTMENT_STATUSES;
module.exports.PRIORITIES = PRIORITIES;
