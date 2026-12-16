const mongoose = require('mongoose');

const workloadLogSchema = new mongoose.Schema(
  {
    actionType: {
      type: String,
      enum: ['WORKLOAD_REASSIGNMENT', 'AUTO_OPTIMIZE', 'EMERGENCY_OVERRIDE'],
      required: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    departmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Department',
      required: true,
    },
    fromDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      default: null,
    },
    toDoctorId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'DoctorProfile',
      required: true,
    },
    appointmentIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'Appointment',
      },
    ],
    estimatedMinutesSaved: {
      type: Number,
      default: 0,
    },
    summary: {
      type: String,
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('WorkloadLog', workloadLogSchema);
