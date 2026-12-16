const mongoose = require('mongoose');

const DOCTOR_STATUSES = [
  'Available',
  'In Consultation',
  'On Break',
  'Busy',
  'Emergency',
  'Offline',
];

const doctorProfileSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      unique: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
      index: true,
    },
    specialization: {
      type: String,
      required: true,
      trim: true,
    },
    qualification: {
      type: String,
      default: 'MD',
    },
    roomNumber: {
      type: String,
      required: true,
      trim: true,
    },
    status: {
      type: String,
      enum: DOCTOR_STATUSES,
      default: 'Available',
      index: true,
    },
    avgConsultMinutes: {
      type: Number,
      default: 8,
      min: 3,
      max: 60,
    },
    breakBufferMinutes: {
      type: Number,
      default: 10,
      min: 0,
      max: 60,
    },
    activeConsultStartedAt: {
      type: Date,
      default: null,
    },
    completedConsultationsCount: {
      type: Number,
      default: 0,
    },
    workingHours: {
      start: { type: String, default: '09:00' },
      end: { type: String, default: '17:00' },
    },
    slotDurationMinutes: {
      type: Number,
      default: 15,
      min: 5,
      max: 60,
    },
    maxDailySlots: {
      type: Number,
      default: 32,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('DoctorProfile', doctorProfileSchema);
module.exports.DOCTOR_STATUSES = DOCTOR_STATUSES;
