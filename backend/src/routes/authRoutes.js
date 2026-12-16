const express = require('express');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const DoctorProfile = require('../models/DoctorProfile');
const env = require('../config/env');
const validate = require('../middleware/validate');
const { authenticate } = require('../middleware/auth');
const { registerPatientSchema, loginSchema } = require('../validators/schemas');

const router = express.Router();

function signToken(user) {
  return jwt.sign(
    {
      userId: user._id,
      role: user.role,
      email: user.email,
    },
    env.jwtSecret,
    { expiresIn: env.jwtExpiresIn }
  );
}

// POST /api/auth/register (Patient registration)
router.post('/register', validate(registerPatientSchema), async (req, res, next) => {
  try {
    const { fullName, email, phone, password, age, gender } = req.body;

    const existing = await User.findOne({ email: email.toLowerCase() });
    if (existing) {
      return res.status(409).json({
        success: false,
        message: 'An account with this email already exists.',
      });
    }

    const user = await User.create({
      fullName,
      email: email.toLowerCase(),
      phone,
      password,
      age,
      gender,
      role: 'Patient',
    });

    const token = signToken(user);
    res.status(201).json({
      success: true,
      message: 'Registration successful',
      token,
      user: user.toSafeObject(),
    });
  } catch (err) {
    next(err);
  }
});

// POST /api/auth/login
router.post('/login', validate(loginSchema), async (req, res, next) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email: email.toLowerCase() }).select('+password');

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
    }

    if (!user.isActive) {
      return res.status(403).json({
        success: false,
        message: 'Account has been deactivated. Contact administration.',
      });
    }

    let doctorProfile = null;
    if (user.role === 'Doctor') {
      doctorProfile = await DoctorProfile.findOne({ userId: user._id }).populate(
        'departmentId',
        'name code floor'
      );
    }

    const token = signToken(user);
    res.json({
      success: true,
      token,
      user: user.toSafeObject(),
      doctorProfile,
    });
  } catch (err) {
    next(err);
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res, next) => {
  try {
    let doctorProfile = null;
    if (req.user.role === 'Doctor') {
      doctorProfile = await DoctorProfile.findOne({ userId: req.user._id }).populate(
        'departmentId',
        'name code floor'
      );
    }

    res.json({
      success: true,
      user: req.user,
      doctorProfile,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
