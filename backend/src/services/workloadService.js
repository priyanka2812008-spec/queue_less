const Appointment = require('../models/Appointment');
const Department = require('../models/Department');
const DoctorProfile = require('../models/DoctorProfile');
const WorkloadLog = require('../models/WorkloadLog');
const { getTodayDateStr } = require('./dateHelper');
const { recalculateDoctorQueue } = require('./etaService');
const { notifyUser } = require('./notificationService');
const { emitWorkloadUpdate } = require('./socketService');

async function computeHospitalWorkload(date = getTodayDateStr()) {
  const [departments, doctors, todayAppointments] = await Promise.all([
    Department.find({ isActive: true }).lean(),
    DoctorProfile.find()
      .populate('userId', 'fullName email phone')
      .populate('departmentId', 'name code floor')
      .lean(),
    Appointment.find({ appointmentDate: date })
      .populate('patientId', 'fullName phone')
      .lean(),
  ]);

  const doctorMetrics = doctors.map((doc) => {
    const docAppts = todayAppointments.filter(
      (a) => String(a.doctorId) === String(doc._id)
    );
    const inConsult = docAppts.find((a) => a.status === 'In Consultation') || null;
    const waiting = docAppts
      .filter((a) => a.status === 'Waiting' || a.status === 'Checked-In')
      .sort((a, b) => (a.queuePosition || 999) - (b.queuePosition || 999));
    const scheduled = docAppts.filter((a) => a.status === 'Scheduled');
    const completed = docAppts.filter((a) => a.status === 'Completed');
    const noShows = docAppts.filter((a) => a.status === 'No-Show');

    const avgConsult = doc.avgConsultMinutes || 8;
    let remainingCurrent = 0;
    if (inConsult) {
      const elapsed =
        (Date.now() - new Date(inConsult.consultStartTime || doc.activeConsultStartedAt || Date.now()).getTime()) /
        60000;
      remainingCurrent = Math.max(2, Math.round(avgConsult - elapsed));
    }

    const totalQueueWaitMinutes = Math.round(
      remainingCurrent +
        waiting.length * avgConsult +
        (doc.status === 'On Break' ? doc.breakBufferMinutes || 10 : 0) +
        (doc.status === 'Emergency' ? 15 : 0)
    );

    // Workload score (0-120+)
    let workloadScore = Math.min(
      120,
      Math.round((totalQueueWaitMinutes / 60) * 70 + waiting.length * 6)
    );
    if (doc.status === 'On Break' && waiting.length > 0) workloadScore += 20;
    if (doc.status === 'Emergency' && waiting.length > 0) workloadScore += 25;
    if (doc.status === 'Offline') workloadScore = 0;

    let loadLevel = 'Optimal';
    if (doc.status === 'Offline') {
      loadLevel = 'Offline';
    } else if (workloadScore >= 75 || waiting.length >= 6 || totalQueueWaitMinutes >= 45) {
      loadLevel = 'Overloaded';
    } else if (workloadScore >= 45 || waiting.length >= 3 || totalQueueWaitMinutes >= 25) {
      loadLevel = 'Moderate';
    }

    const avgPatientWait =
      waiting.length > 0
        ? Math.round(
            waiting.reduce((acc, w) => acc + (w.estimatedWaitMinutes || 0), 0) /
              waiting.length
          )
        : 0;

    return {
      doctorId: String(doc._id),
      userId: doc.userId?._id ? String(doc.userId._id) : null,
      doctorName: doc.userId?.fullName || 'Unknown Doctor',
      departmentId: String(doc.departmentId?._id || doc.departmentId),
      departmentName: doc.departmentId?.name || 'General',
      departmentCode: doc.departmentId?.code || 'OPD',
      specialization: doc.specialization,
      roomNumber: doc.roomNumber,
      status: doc.status,
      avgConsultMinutes: avgConsult,
      currentToken: inConsult ? inConsult.tokenNumber : null,
      waitingCount: waiting.length,
      scheduledCount: scheduled.length,
      completedCount: completed.length,
      noShowCount: noShows.length,
      totalQueueWaitMinutes,
      avgPatientWaitMinutes: avgPatientWait,
      workloadScore,
      loadLevel,
      waitingPatients: waiting.map((w) => ({
        _id: String(w._id),
        tokenNumber: w.tokenNumber,
        patientName: w.patientId?.fullName || 'Patient',
        priority: w.priority,
        status: w.status,
        estimatedWaitMinutes: w.estimatedWaitMinutes,
      })),
    };
  });

  // Detect department-level imbalances and generate optimization recommendations
  const recommendations = [];

  for (const dept of departments) {
    const deptDoctors = doctorMetrics.filter(
      (d) => d.departmentId === String(dept._id) && d.status !== 'Offline'
    );
    if (deptDoctors.length < 2) continue;

    const overloaded = deptDoctors
      .filter(
        (d) =>
          (d.loadLevel === 'Overloaded' || d.waitingCount >= 4 || d.totalQueueWaitMinutes >= 32) &&
          d.waitingPatients.some((p) => p.priority === 'Normal')
      )
      .sort((a, b) => b.totalQueueWaitMinutes - a.totalQueueWaitMinutes);

    const underutilized = deptDoctors
      .filter(
        (d) =>
          (d.status === 'Available' || d.status === 'In Consultation') &&
          d.loadLevel !== 'Overloaded'
      )
      .sort((a, b) => a.totalQueueWaitMinutes - b.totalQueueWaitMinutes);

    if (overloaded.length === 0 || underutilized.length === 0) continue;

    for (const source of overloaded) {
      const target = underutilized.find(
        (t) =>
          t.doctorId !== source.doctorId &&
          source.totalQueueWaitMinutes - t.totalQueueWaitMinutes >= 16 &&
          source.waitingCount - t.waitingCount >= 2
      );
      if (!target) continue;

      const movableCandidates = source.waitingPatients
        .filter((p) => p.priority === 'Normal')
        .reverse(); // Move tail-end normal patients

      const diffCount = Math.floor((source.waitingCount - target.waitingCount) / 2);
      const moveCount = Math.max(1, Math.min(diffCount, movableCandidates.length, 3));
      const selected = movableCandidates.slice(0, moveCount);

      if (selected.length === 0) continue;

      const currentMaxWait = selected[0].estimatedWaitMinutes || source.totalQueueWaitMinutes;
      const projectedTargetWait =
        target.totalQueueWaitMinutes + (selected.length - 1) * target.avgConsultMinutes;
      const estimatedWaitSavedPerPatient = Math.max(
        5,
        currentMaxWait - projectedTargetWait
      );

      recommendations.push({
        id: `${source.doctorId}->${target.doctorId}`,
        departmentId: String(dept._id),
        departmentName: dept.name,
        departmentCode: dept.code,
        fromDoctor: {
          doctorId: source.doctorId,
          doctorName: source.doctorName,
          waitingCount: source.waitingCount,
          totalQueueWaitMinutes: source.totalQueueWaitMinutes,
          loadLevel: source.loadLevel,
        },
        toDoctor: {
          doctorId: target.doctorId,
          doctorName: target.doctorName,
          waitingCount: target.waitingCount,
          totalQueueWaitMinutes: target.totalQueueWaitMinutes,
          status: target.status,
          loadLevel: target.loadLevel,
        },
        suggestedAppointments: selected,
        estimatedMinutesSaved: estimatedWaitSavedPerPatient * selected.length,
        estimatedWaitSavedPerPatient,
        reason: `${source.doctorName} has ${source.waitingCount} waiting (~${source.totalQueueWaitMinutes}m backlog) while ${target.doctorName} has ${target.waitingCount} waiting (~${target.totalQueueWaitMinutes}m).`,
      });
    }
  }

  const totalWaiting = doctorMetrics.reduce((s, d) => s + d.waitingCount, 0);
  const totalCompleted = doctorMetrics.reduce((s, d) => s + d.completedCount, 0);
  const totalInConsultation = doctorMetrics.filter((d) => d.currentToken).length;
  const overloadedCount = doctorMetrics.filter((d) => d.loadLevel === 'Overloaded').length;
  const activeDocs = doctorMetrics.filter((d) => d.status !== 'Offline');
  const avgHospitalWait =
    activeDocs.length > 0
      ? Math.round(
          activeDocs.reduce((s, d) => s + d.avgPatientWaitMinutes, 0) / activeDocs.length
        )
      : 0;

  return {
    date,
    kpis: {
      totalWaiting,
      totalInConsultation,
      totalCompleted,
      overloadedDoctorsCount: overloadedCount,
      avgHospitalWaitMinutes: avgHospitalWait,
      activeRecommendationsCount: recommendations.length,
    },
    doctors: doctorMetrics,
    recommendations,
  };
}

async function reassignAppointments({ appointmentIds, toDoctorId, performedByUserId, actionType = 'WORKLOAD_REASSIGNMENT' }) {
  const targetDoctor = await DoctorProfile.findById(toDoctorId)
    .populate('userId', 'fullName email')
    .populate('departmentId', 'name code');

  if (!targetDoctor) {
    const err = new Error('Target doctor not found');
    err.statusCode = 404;
    throw err;
  }

  if (targetDoctor.status === 'Offline') {
    const err = new Error('Cannot reassign patients to an offline doctor');
    err.statusCode = 400;
    throw err;
  }

  const appointments = await Appointment.find({
    _id: { $in: appointmentIds },
    status: { $in: ['Waiting', 'Checked-In', 'Scheduled'] },
  }).populate('patientId', 'fullName email');

  if (appointments.length === 0) {
    const err = new Error('No eligible waiting or scheduled appointments found to reassign');
    err.statusCode = 400;
    throw err;
  }

  const sourceDoctorIds = new Set();
  const affectedDates = new Set();
  let totalMinutesSaved = 0;

  for (const appt of appointments) {
    if (String(appt.doctorId) === String(toDoctorId)) continue;
    const oldWait = appt.estimatedWaitMinutes || 25;
    sourceDoctorIds.add(String(appt.doctorId));
    affectedDates.add(appt.appointmentDate);

    appt.reassignedFromDoctorId = appt.doctorId;
    appt.doctorId = targetDoctor._id;
    appt.departmentId = targetDoctor.departmentId._id || targetDoctor.departmentId;
    await appt.save();

    totalMinutesSaved += Math.max(5, Math.round(oldWait * 0.45));
  }

  // Recalculate target doctor queue and all affected source queues
  const dateStr = [...affectedDates][0] || getTodayDateStr();
  const targetQueueResult = await recalculateDoctorQueue(toDoctorId, dateStr, true);

  for (const srcDocId of sourceDoctorIds) {
    await recalculateDoctorQueue(srcDocId, dateStr, true);
  }

  // Notify reassigned patients with updated ETA
  const updatedAppts = await Appointment.find({ _id: { $in: appointmentIds } });
  for (const appt of updatedAppts) {
    await notifyUser({
      userId: appt.patientId,
      title: `Doctor Optimized for Token ${appt.tokenNumber}`,
      message: `To reduce your waiting time, your queue token ${appt.tokenNumber} has been assigned to ${targetDoctor.userId.fullName} (Room ${targetDoctor.roomNumber}). New estimated wait: ${appt.estimatedWaitMinutes} mins.`,
      type: 'workload_reassignment',
      metadata: {
        appointmentId: appt._id,
        tokenNumber: appt.tokenNumber,
        newDoctorName: targetDoctor.userId.fullName,
        newEstimatedWait: appt.estimatedWaitMinutes,
      },
      sendEmailNotification: true,
    });
  }

  // Notify target doctor
  await notifyUser({
    userId: targetDoctor.userId._id,
    title: 'Queue Workload Balanced',
    message: `${updatedAppts.length} patient(s) reassigned to your queue (${updatedAppts
      .map((a) => a.tokenNumber)
      .join(', ')}).`,
    type: 'workload_reassignment',
  });

  const log = await WorkloadLog.create({
    actionType,
    performedBy: performedByUserId,
    departmentId: targetDoctor.departmentId._id || targetDoctor.departmentId,
    fromDoctorId: [...sourceDoctorIds][0] || null,
    toDoctorId: targetDoctor._id,
    appointmentIds: updatedAppts.map((a) => a._id),
    estimatedMinutesSaved: totalMinutesSaved,
    summary: `Reassigned ${updatedAppts.length} patient(s) to ${targetDoctor.userId.fullName} (${targetDoctor.departmentId.name}).`,
  });

  const workloadSnapshot = await computeHospitalWorkload(dateStr);
  emitWorkloadUpdate(workloadSnapshot);

  return {
    reassignedCount: updatedAppts.length,
    log,
    targetQueueSummary: targetQueueResult?.summary,
    workload: workloadSnapshot,
  };
}

module.exports = {
  computeHospitalWorkload,
  reassignAppointments,
};
