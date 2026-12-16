const mongoose = require('mongoose');

const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 6,
    },
    description: {
      type: String,
      default: '',
    },
    floor: {
      type: String,
      default: 'Ground Floor',
    },
    defaultConsultMinutes: {
      type: Number,
      default: 8,
      min: 3,
      max: 60,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Department', departmentSchema);
