const { z } = require('zod');

const registerPatientSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters').max(100),
  email: z.string().trim().email('Valid email address is required'),
  phone: z.string().trim().min(7, 'Valid phone number is required').max(20),
  password: z.string().min(6, 'Password must be at least 6 characters'),
  age: z.coerce.number().int().min(0, 'Age must be positive').max(130, 'Invalid age'),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']),
});

const loginSchema = z.object({
  email: z.string().trim().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
});

const bookAppointmentSchema = z.object({
  departmentId: z.string().min(1, 'Department is required'),
  doctorId: z.string().min(1, 'Doctor is required'),
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  slotTime: z.string().min(3, 'Time slot is required'),
  reasonForVisit: z.string().trim().max(300).optional(),
});

const rescheduleAppointmentSchema = z.object({
  appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be YYYY-MM-DD'),
  slotTime: z.string().min(3, 'New slot time is required'),
  doctorId: z.string().optional(),
});

const walkInSchema = z.object({
  patientId: z.string().optional(),
  fullName: z.string().trim().min(2, 'Patient name is required').optional(),
  email: z.string().trim().email('Valid email required').optional(),
  phone: z.string().trim().min(7, 'Phone number required').optional(),
  age: z.coerce.number().int().min(0).max(130).optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  departmentId: z.string().min(1, 'Department is required'),
  doctorId: z.string().min(1, 'Doctor is required'),
  priority: z.enum(['Normal', 'Urgent']).default('Normal'),
  reasonForVisit: z.string().trim().max(300).optional(),
});

const doctorStatusSchema = z.object({
  status: z.enum(['Available', 'In Consultation', 'On Break', 'Busy', 'Emergency', 'Offline']),
  breakBufferMinutes: z.coerce.number().int().min(0).max(60).optional(),
});

const reassignSchema = z.object({
  appointmentIds: z.array(z.string().min(1)).min(1, 'Select at least one patient'),
  toDoctorId: z.string().min(1, 'Target doctor is required'),
});

const createDepartmentSchema = z.object({
  name: z.string().trim().min(2).max(80),
  code: z.string().trim().min(2).max(6).transform((s) => s.toUpperCase()),
  description: z.string().trim().max(300).optional(),
  floor: z.string().trim().max(50).optional(),
  defaultConsultMinutes: z.coerce.number().int().min(3).max(60).default(8),
});

const createDoctorSchema = z.object({
  fullName: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  phone: z.string().trim().min(7).max(20),
  password: z.string().min(6).default('Doctor@123'),
  departmentId: z.string().min(1),
  specialization: z.string().trim().min(2),
  qualification: z.string().trim().default('MD'),
  roomNumber: z.string().trim().min(1),
  avgConsultMinutes: z.coerce.number().int().min(3).max(60).default(8),
  slotDurationMinutes: z.coerce.number().int().min(5).max(60).default(15),
});

const emergencyRegisterSchema = z.object({
  patientId: z.string().optional(),
  fullName: z.string().trim().min(2).optional(),
  phone: z.string().trim().min(7).optional(),
  age: z.coerce.number().int().min(0).max(130).optional(),
  gender: z.enum(['Male', 'Female', 'Other', 'Prefer not to say']).optional(),
  departmentId: z.string().min(1, 'Department is required'),
  doctorId: z.string().min(1, 'Target doctor is required'),
  triageLevel: z.enum(['Critical', 'High', 'Moderate']).default('Critical'),
  emergencyNotes: z.string().trim().min(3, 'Emergency triage notes are required').max(400),
  immediateOverride: z.boolean().default(true),
});

module.exports = {
  registerPatientSchema,
  loginSchema,
  bookAppointmentSchema,
  rescheduleAppointmentSchema,
  walkInSchema,
  doctorStatusSchema,
  reassignSchema,
  createDepartmentSchema,
  createDoctorSchema,
  emergencyRegisterSchema,
};
