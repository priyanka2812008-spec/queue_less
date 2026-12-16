const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    type: {
      type: String,
      enum: [
        'queue_update',
        'appointment_confirmed',
        'appointment_cancelled',
        'appointment_rescheduled',
        'check_in',
        'consultation_ready',
        'workload_reassignment',
        'emergency_alert',
        'doctor_status',
      ],
      default: 'queue_update',
    },
    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },
    emailStatus: {
      type: String,
      enum: ['sent', 'mocked', 'skipped', 'failed'],
      default: 'skipped',
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Notification', notificationSchema);
