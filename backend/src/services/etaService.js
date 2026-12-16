const Appointment = require('../models/Appointment');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const { getTodayDateStr } = require('./dateHelper');
const { emitQueueUpdate } = require('./socketService');

const PRIORITY_WEIGHTS = {
  Emergency: 3,
  Urgent: 2,
  Normal: 1,
};

async function getNextTokenForDepartment(departmentId, appointmentDate) {
  const dept = await Department.findById(departmentId);
  if (!dept) {
    const err = new Error('Department not found');
    err.statusCode = 404;
    throw err;
  }

  const lastAppointment = await Appointment.findOne({
    departmentId,
    appointmentDate,
  })
    .sort({ tokenSequence: -1 })
    .select('tokenSequence')
    .lean();

  const nextSeq = (lastAppointment?.tokenSequence || 0) + 1;
  const tokenNumber = `${dept.code}-${String(nextSeq).padStart(3, '0')}`;

  return { tokenNumber, tokenSequence: nextSeq, department: dept };
}

function getDoctorDelayBuffer(doctor) {
  if (!doctor) return 0;
  if (doctor.status === 'On Break') return doctor.breakBufferMinutes || 10;
  if (doctor.status === 'Emergency') return 15;
  if (doctor.status === 'Busy') return 5;
  return 0;
}

async function recalculateDoctorQueue(doctorId, appointmentDate = getTodayDateStr(), shouldEmit = true) {
  const doctor = await DoctorProfile.findById(doctorId).populate('userId', 'fullName email');
  if (!doctor) return null;

  const activeAppointments = await Appointment.find({
    doctorId,
    appointmentDate,
    status: { $in: ['In Consultation', 'Waiting', 'Checked-In', 'Scheduled'] },
  }).populate('patientId', 'fullName phone age gender');

  const inConsult = activeAppointments.find((a) => a.status === 'In Consultation') || null;

  // Live queue = Waiting + Checked-In
  const waitingQueue = activeAppointments
    .filter((a) => a.status === 'Waiting' || a.status === 'Checked-In')
    .sort((a, b) => {
      if (b.priorityWeight !== a.priorityWeight) {
        return b.priorityWeight - a.priorityWeight;
      }
      // Waiting patients are ahead of Checked-In patients awaiting triage/queue confirmation
      if (a.status !== b.status) {
        return a.status === 'Waiting' ? -1 : 1;
      }
      const aTime = a.queueJoinedAt ? new Date(a.queueJoinedAt).getTime() : 0;
      const bTime = b.queueJoinedAt ? new Date(b.queueJoinedAt).getTime() : 0;
      if (aTime !== bTime) return aTime - bTime;
      return a.tokenSequence - b.tokenSequence;
    });

  // Scheduled (not yet arrived) for same day
  const scheduledList = activeAppointments
    .filter((a) => a.status === 'Scheduled')
    .sort((a, b) => a.slotTime.localeCompare(b.slotTime));

  const avgConsult = doctor.avgConsultMinutes || 8;
  let remainingCurrent = 0;

  if (inConsult) {
    const startTime = inConsult.consultStartTime || doctor.activeConsultStartedAt || new Date();
    const elapsedMins = (Date.now() - new Date(startTime).getTime()) / 60000;
    remainingCurrent = Math.max(2, Math.round(avgConsult - elapsedMins));
  }

  const breakBuffer = getDoctorDelayBuffer(doctor);
  const bulkOps = [];

  if (inConsult) {
    inConsult.queuePosition = 0;
    inConsult.patientsAhead = 0;
    inConsult.estimatedWaitMinutes = 0;
    bulkOps.push({
      updateOne: {
        filter: { _id: inConsult._id },
        update: {
          $set: {
            queuePosition: 0,
            patientsAhead: 0,
            estimatedWaitMinutes: 0,
          },
        },
      },
    });
  }

  waitingQueue.forEach((appt, idx) => {
    const isEmergencyPatient = appt.priority === 'Emergency';
    const effectiveBuffer = isEmergencyPatient && doctor.status === 'Emergency' ? 0 : breakBuffer;
    const aheadCount = idx + (inConsult ? 1 : 0);
    const eta =
      idx === 0 && !inConsult
        ? effectiveBuffer
        : Math.max(0, Math.round(remainingCurrent + effectiveBuffer + idx * avgConsult));

    appt.queuePosition = idx + 1;
    appt.patientsAhead = aheadCount;
    appt.estimatedWaitMinutes = eta;

    bulkOps.push({
      updateOne: {
        filter: { _id: appt._id },
        update: {
          $set: {
            queuePosition: idx + 1,
            patientsAhead: aheadCount,
            estimatedWaitMinutes: eta,
          },
        },
      },
    });
  });

  scheduledList.forEach((appt, sIdx) => {
    const aheadCount = waitingQueue.length + (inConsult ? 1 : 0) + sIdx;
    const eta = Math.max(
      0,
      Math.round(remainingCurrent + breakBuffer + (waitingQueue.length + sIdx) * avgConsult)
    );
    appt.queuePosition = waitingQueue.length + sIdx + 1;
    appt.patientsAhead = aheadCount;
    appt.estimatedWaitMinutes = eta;

    bulkOps.push({
      updateOne: {
        filter: { _id: appt._id },
        update: {
          $set: {
            queuePosition: waitingQueue.length + sIdx + 1,
            patientsAhead: aheadCount,
            estimatedWaitMinutes: eta,
          },
        },
      },
    });
  });

  if (bulkOps.length > 0) {
    await Appointment.bulkWrite(bulkOps);
  }

  const summary = {
    doctorId: String(doctor._id),
    departmentId: String(doctor.departmentId),
    doctorStatus: doctor.status,
    avgConsultMinutes: avgConsult,
    currentToken: inConsult ? inConsult.tokenNumber : null,
    currentAppointmentId: inConsult ? String(inConsult._id) : null,
    waitingCount: waitingQueue.length,
    scheduledCount: scheduledList.length,
    totalRemainingWaitMinutes:
      waitingQueue.length > 0
        ? waitingQueue[waitingQueue.length - 1].estimatedWaitMinutes + avgConsult
        : remainingCurrent,
  };

  if (shouldEmit) {
    emitQueueUpdate({
      doctorId: doctor._id,
      departmentId: doctor.departmentId,
      summary,
    });
  }

  return {
    doctor,
    inConsult,
    waitingQueue,
    scheduledList,
    summary,
  };
}

module.exports = {
  PRIORITY_WEIGHTS,
  getNextTokenForDepartment,
  recalculateDoctorQueue,
  getDoctorDelayBuffer,
};
