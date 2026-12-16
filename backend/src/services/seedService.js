const User = require('../models/User');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const Appointment = require('../models/Appointment');
const Notification = require('../models/Notification');
const { getTodayDateStr } = require('./dateHelper');
const { recalculateDoctorQueue } = require('./etaService');

async function seedIfEmpty() {
  const userCount = await User.countDocuments();
  if (userCount > 0) {
    return { seeded: false, reason: 'Database already populated' };
  }

  console.log('[Seed] Initializing QueueLess hospital operations data...');
  const today = getTodayDateStr();
  const tomorrowDate = new Date();
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const tomorrow = tomorrowDate.toISOString().split('T')[0];

  // 1. Departments
  const [gmDept, cardDept, orthDept, pedsDept] = await Department.create([
    {
      name: 'General Medicine',
      code: 'GM',
      description: 'Primary care, acute fever, chronic disease follow-ups, and general OPD triage.',
      floor: '1st Floor · Wing A',
      defaultConsultMinutes: 7,
    },
    {
      name: 'Cardiology',
      code: 'CARD',
      description: 'Cardiac consultations, ECG evaluation, hypertension & chest pain management.',
      floor: '2nd Floor · Wing B',
      defaultConsultMinutes: 10,
    },
    {
      name: 'Orthopedics',
      code: 'ORTH',
      description: 'Fracture care, joint pain, sports injuries, and post-op mobility review.',
      floor: '1st Floor · Wing C',
      defaultConsultMinutes: 9,
    },
    {
      name: 'Pediatrics',
      code: 'PEDS',
      description: 'Child health, immunizations, pediatric acute care, and growth monitoring.',
      floor: '2nd Floor · Wing A',
      defaultConsultMinutes: 8,
    },
  ]);

  // 2. Staff Users
  const defaultPassword = 'Password@123';
  const [adminUser, receptionistUser, emergencyUser] = await User.create([
    {
      fullName: 'Elena Vance',
      email: 'admin@queueless.hospital',
      phone: '+1-555-0101',
      password: defaultPassword,
      role: 'Admin',
      age: 39,
      gender: 'Female',
    },
    {
      fullName: 'Maya Patel',
      email: 'reception@queueless.hospital',
      phone: '+1-555-0102',
      password: defaultPassword,
      role: 'Receptionist',
      age: 29,
      gender: 'Female',
    },
    {
      fullName: 'Marcus Cole',
      email: 'emergency@queueless.hospital',
      phone: '+1-555-0103',
      password: defaultPassword,
      role: 'Emergency Staff',
      age: 34,
      gender: 'Male',
    },
  ]);

  // 3. Doctor Users & Profiles
  const doctorUsers = await User.create([
    {
      fullName: 'Dr. Aarav Sharma',
      email: 'dr.sharma@queueless.hospital',
      phone: '+1-555-0201',
      password: defaultPassword,
      role: 'Doctor',
      age: 42,
      gender: 'Male',
    },
    {
      fullName: 'Dr. Priya Kapoor',
      email: 'dr.kapoor@queueless.hospital',
      phone: '+1-555-0202',
      password: defaultPassword,
      role: 'Doctor',
      age: 36,
      gender: 'Female',
    },
    {
      fullName: 'Dr. Vikram Iyer',
      email: 'dr.iyer@queueless.hospital',
      phone: '+1-555-0203',
      password: defaultPassword,
      role: 'Doctor',
      age: 48,
      gender: 'Male',
    },
    {
      fullName: 'Dr. Sophia Chen',
      email: 'dr.chen@queueless.hospital',
      phone: '+1-555-0204',
      password: defaultPassword,
      role: 'Doctor',
      age: 38,
      gender: 'Female',
    },
    {
      fullName: 'Dr. Rohan Verma',
      email: 'dr.verma@queueless.hospital',
      phone: '+1-555-0205',
      password: defaultPassword,
      role: 'Doctor',
      age: 44,
      gender: 'Male',
    },
    {
      fullName: 'Dr. Meera Nair',
      email: 'dr.nair@queueless.hospital',
      phone: '+1-555-0206',
      password: defaultPassword,
      role: 'Doctor',
      age: 37,
      gender: 'Female',
    },
  ]);

  const now = Date.now();
  const [drSharma, drKapoor, drIyer, drChen, drVerma, drNair] = await DoctorProfile.create([
    {
      userId: doctorUsers[0]._id,
      departmentId: gmDept._id,
      specialization: 'Internal & General Medicine',
      qualification: 'MD, FACP',
      roomNumber: 'GM-101',
      status: 'In Consultation',
      avgConsultMinutes: 7,
      activeConsultStartedAt: new Date(now - 2 * 60000),
      completedConsultationsCount: 17,
    },
    {
      userId: doctorUsers[1]._id,
      departmentId: gmDept._id,
      specialization: 'General & Preventive Medicine',
      qualification: 'MD',
      roomNumber: 'GM-102',
      status: 'Available',
      avgConsultMinutes: 7,
      completedConsultationsCount: 9,
    },
    {
      userId: doctorUsers[2]._id,
      departmentId: cardDept._id,
      specialization: 'Interventional Cardiology',
      qualification: 'DM Cardiology',
      roomNumber: 'CD-201',
      status: 'In Consultation',
      avgConsultMinutes: 10,
      activeConsultStartedAt: new Date(now - 4 * 60000),
      completedConsultationsCount: 3,
    },
    {
      userId: doctorUsers[3]._id,
      departmentId: cardDept._id,
      specialization: 'Clinical Cardiology',
      qualification: 'MD, FACC',
      roomNumber: 'CD-202',
      status: 'Available',
      avgConsultMinutes: 10,
      completedConsultationsCount: 4,
    },
    {
      userId: doctorUsers[4]._id,
      departmentId: orthDept._id,
      specialization: 'Orthopedic Surgery & Trauma',
      qualification: 'MS Ortho',
      roomNumber: 'OR-105',
      status: 'In Consultation',
      avgConsultMinutes: 9,
      activeConsultStartedAt: new Date(now - 3 * 60000),
      completedConsultationsCount: 2,
    },
    {
      userId: doctorUsers[5]._id,
      departmentId: pedsDept._id,
      specialization: 'Pediatrics & Neonatology',
      qualification: 'MD Pediatrics',
      roomNumber: 'PD-205',
      status: 'Available',
      avgConsultMinutes: 8,
      completedConsultationsCount: 5,
    },
  ]);

  // 4. Demo Patients
  const patientSeeds = [
    { fullName: 'Rohan Mehta', email: 'patient@queueless.hospital', phone: '+1-555-1001', age: 32, gender: 'Male' },
    { fullName: 'Ananya Gupta', email: 'ananya.g@example.com', phone: '+1-555-1002', age: 27, gender: 'Female' },
    { fullName: 'Vikram Desai', email: 'vikram.d@example.com', phone: '+1-555-1003', age: 54, gender: 'Male' },
    { fullName: 'Neha Kulkarni', email: 'neha.k@example.com', phone: '+1-555-1004', age: 41, gender: 'Female' },
    { fullName: 'Siddharth Rao', email: 'siddharth.r@example.com', phone: '+1-555-1005', age: 29, gender: 'Male' },
    { fullName: 'Kavita Joshi', email: 'kavita.j@example.com', phone: '+1-555-1006', age: 63, gender: 'Female' },
    { fullName: 'Arjun Malhotra', email: 'arjun.m@example.com', phone: '+1-555-1007', age: 35, gender: 'Male' },
    { fullName: 'Deepika Nair', email: 'deepika.n@example.com', phone: '+1-555-1008', age: 46, gender: 'Female' },
    { fullName: 'Karan Singh', email: 'karan.s@example.com', phone: '+1-555-1009', age: 58, gender: 'Male' },
    { fullName: 'Pooja Sharma', email: 'pooja.s@example.com', phone: '+1-555-1010', age: 24, gender: 'Female' },
    { fullName: 'Rahul Khanna', email: 'rahul.k@example.com', phone: '+1-555-1011', age: 49, gender: 'Male' },
    { fullName: 'Meenakshi Iyer', email: 'meenakshi.i@example.com', phone: '+1-555-1012', age: 38, gender: 'Female' },
  ];

  const patients = await User.create(
    patientSeeds.map((p) => ({
      ...p,
      password: defaultPassword,
      role: 'Patient',
    }))
  );

  const mainPatient = patients[0]; // Rohan Mehta -> GM-024

  // 5. Appointments & Live Queue for Today
  const apptsToCreate = [
    // Completed earlier today for GM
    {
      patientId: patients[10]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '09:30',
      tokenNumber: 'GM-017',
      tokenSequence: 17,
      status: 'Completed',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Seasonal viral fever review',
      checkInTime: new Date(now - 50 * 60000),
      queueJoinedAt: new Date(now - 48 * 60000),
      consultStartTime: new Date(now - 15 * 60000),
      consultEndTime: new Date(now - 8 * 60000),
      actualDurationMinutes: 7,
    },
    // GM-018 currently In Consultation with Dr. Sharma
    {
      patientId: patients[1]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '10:00',
      tokenNumber: 'GM-018',
      tokenSequence: 18,
      status: 'In Consultation',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Persistent cough & mild fever',
      checkInTime: new Date(now - 35 * 60000),
      queueJoinedAt: new Date(now - 33 * 60000),
      consultStartTime: new Date(now - 2 * 60000),
    },
    // GM-019 .. GM-023 waiting ahead of Rohan Mehta (GM-024) -> 6 patients ahead total (including GM-018)
    {
      patientId: patients[2]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '10:15',
      tokenNumber: 'GM-019',
      tokenSequence: 19,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Hypertension medication renewal',
      checkInTime: new Date(now - 30 * 60000),
      queueJoinedAt: new Date(now - 29 * 60000),
    },
    {
      patientId: patients[3]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '10:30',
      tokenNumber: 'GM-020',
      tokenSequence: 20,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Annual wellness lab review',
      checkInTime: new Date(now - 26 * 60000),
      queueJoinedAt: new Date(now - 25 * 60000),
    },
    {
      patientId: patients[4]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '10:45',
      tokenNumber: 'GM-021',
      tokenSequence: 21,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Migraine and fatigue',
      checkInTime: new Date(now - 22 * 60000),
      queueJoinedAt: new Date(now - 21 * 60000),
    },
    {
      patientId: patients[5]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '11:00',
      tokenNumber: 'GM-022',
      tokenSequence: 22,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Diabetes HbA1c review',
      checkInTime: new Date(now - 18 * 60000),
      queueJoinedAt: new Date(now - 17 * 60000),
    },
    {
      patientId: patients[6]._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '11:15',
      tokenNumber: 'GM-023',
      tokenSequence: 23,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Gastrointestinal discomfort',
      checkInTime: new Date(now - 14 * 60000),
      queueJoinedAt: new Date(now - 13 * 60000),
    },
    // GM-024 -> Main demo patient (Rohan Mehta)!
    {
      patientId: mainPatient._id,
      doctorId: drSharma._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '11:30',
      tokenNumber: 'GM-024',
      tokenSequence: 24,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Persistent fatigue & thyroid checkup',
      checkInTime: new Date(now - 10 * 60000),
      queueJoinedAt: new Date(now - 9 * 60000),
    },
    // GM-025 -> Scheduled / Checked-In on Dr. Kapoor (only 1 patient!)
    {
      patientId: patients[7]._id,
      doctorId: drKapoor._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '11:30',
      tokenNumber: 'GM-025',
      tokenSequence: 25,
      status: 'Waiting',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'General health consultation',
      checkInTime: new Date(now - 6 * 60000),
      queueJoinedAt: new Date(now - 5 * 60000),
    },
    // Scheduled patient waiting to arrive at Reception
    {
      patientId: patients[11]._id,
      doctorId: drKapoor._id,
      departmentId: gmDept._id,
      appointmentDate: today,
      slotTime: '14:00',
      tokenNumber: 'GM-026',
      tokenSequence: 26,
      status: 'Scheduled',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Follow-up blood pressure check',
    },
    // Cardiology Queue
    {
      patientId: patients[8]._id,
      doctorId: drIyer._id,
      departmentId: cardDept._id,
      appointmentDate: today,
      slotTime: '10:30',
      tokenNumber: 'CARD-004',
      tokenSequence: 4,
      status: 'In Consultation',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'ECG & lipid profile consultation',
      checkInTime: new Date(now - 20 * 60000),
      queueJoinedAt: new Date(now - 19 * 60000),
      consultStartTime: new Date(now - 4 * 60000),
    },
    {
      patientId: patients[9]._id,
      doctorId: drIyer._id,
      departmentId: cardDept._id,
      appointmentDate: today,
      slotTime: '11:00',
      tokenNumber: 'CARD-005',
      tokenSequence: 5,
      status: 'Waiting',
      priority: 'Urgent',
      priorityWeight: 2,
      reasonForVisit: 'Palpitations and dizziness',
      checkInTime: new Date(now - 12 * 60000),
      queueJoinedAt: new Date(now - 11 * 60000),
    },
    // Orthopedics Queue
    {
      patientId: patients[10]._id,
      doctorId: drVerma._id,
      departmentId: orthDept._id,
      appointmentDate: today,
      slotTime: '11:00',
      tokenNumber: 'ORTH-002',
      tokenSequence: 2,
      status: 'In Consultation',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Knee X-ray evaluation',
      checkInTime: new Date(now - 18 * 60000),
      queueJoinedAt: new Date(now - 17 * 60000),
      consultStartTime: new Date(now - 3 * 60000),
    },
    // Tomorrow scheduled appointment for mainPatient so reschedule/cancel works immediately too
    {
      patientId: mainPatient._id,
      doctorId: drChen._id,
      departmentId: cardDept._id,
      appointmentDate: tomorrow,
      slotTime: '10:30',
      tokenNumber: 'CARD-001',
      tokenSequence: 1,
      status: 'Scheduled',
      priority: 'Normal',
      priorityWeight: 1,
      reasonForVisit: 'Preventive cardiac screening',
    },
  ];

  await Appointment.create(apptsToCreate);

  // Recalculate all doctor queues for today
  for (const doc of [drSharma, drKapoor, drIyer, drChen, drVerma, drNair]) {
    await recalculateDoctorQueue(doc._id, today, false);
  }

  // Initial notifications
  await Notification.create([
    {
      userId: mainPatient._id,
      title: 'Checked-In to Live Queue (GM-024)',
      message:
        'You are checked in for Dr. Aarav Sharma (Room GM-101). Live wait time updates automatically as consultations progress.',
      type: 'check_in',
      emailStatus: 'mocked',
    },
    {
      userId: adminUser._id,
      title: 'Workload Imbalance Detected in General Medicine',
      message:
        'Dr. Aarav Sharma has 6 patients waiting (~40+ mins) while Dr. Priya Kapoor is Available with 1 patient.',
      type: 'workload_reassignment',
    },
    {
      userId: receptionistUser._id,
      title: 'OPD Morning Shift Active',
      message: 'All 4 OPD departments are online. Real-time token synchronization is enabled.',
      type: 'queue_update',
    },
    {
      userId: emergencyUser._id,
      title: 'Emergency Triage Console Ready',
      message: 'Priority override channels connected to all active OPD doctors.',
      type: 'emergency_alert',
    },
  ]);

  console.log('[Seed] Hospital dataset initialized successfully.');
  return { seeded: true };
}

module.exports = {
  seedIfEmpty,
};
