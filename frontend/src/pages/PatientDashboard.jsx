import { useState, useEffect, useCallback } from 'react';
import {
  Activity,
  CalendarPlus,
  CalendarClock,
  Clock,
  Users,
  Stethoscope,
  MapPin,
  CheckCircle2,
  XCircle,
  RefreshCw,
  LayoutGrid,
} from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import Layout from '../components/Layout';
import LiveQueueBoard from '../components/LiveQueueBoard';
import {
  AppointmentStatusBadge,
  DoctorStatusBadge,
  PriorityBadge,
} from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';

export default function PatientDashboard() {
  const { socket } = useSocket();
  const [activeTab, setActiveTab] = useState('live');
  const [loading, setLoading] = useState(true);
  const [liveData, setLiveData] = useState(null);
  const [appointments, setAppointments] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Booking state
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedDoctor, setSelectedDoctor] = useState('');
  const [selectedDate, setSelectedDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [slots, setSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState('');
  const [reason, setReason] = useState('');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Reschedule modal state
  const [rescheduleTarget, setRescheduleTarget] = useState(null);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState([]);
  const [rescheduleSlot, setRescheduleSlot] = useState('');
  const [rescheduleBusy, setRescheduleBusy] = useState(false);

  const fetchPatientData = useCallback(async () => {
    try {
      const [liveRes, myRes, deptRes, docRes] = await Promise.all([
        api.get('/queue/patient-live'),
        api.get('/appointments/my'),
        api.get('/appointments/departments'),
        api.get('/appointments/doctors'),
      ]);
      setLiveData(liveRes.data.activeAppointment);
      setAppointments(myRes.data.appointments || []);
      setDepartments(deptRes.data.departments || []);
      setDoctors(docRes.data.doctors || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load patient dashboard.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchPatientData();
  }, [fetchPatientData]);

  // Real-time Socket.IO sync
  useEffect(() => {
    if (!socket) return;
    const doctorId = liveData?.doctorId?._id;
    if (doctorId) {
      socket.emit('join:doctor', doctorId);
    }

    const handleRealtime = () => {
      fetchPatientData();
    };

    socket.on('queue:updated', handleRealtime);
    socket.on('doctor:status_changed', handleRealtime);
    socket.on('notification:new', handleRealtime);

    return () => {
      if (doctorId) socket.emit('leave:doctor', doctorId);
      socket.off('queue:updated', handleRealtime);
      socket.off('doctor:status_changed', handleRealtime);
      socket.off('notification:new', handleRealtime);
    };
  }, [socket, liveData?.doctorId?._id, fetchPatientData]);

  // Load slots when booking doctor/date changes
  useEffect(() => {
    if (!selectedDoctor || !selectedDate) {
      setSlots([]);
      return;
    }
    let cancelled = false;
    setSlotsLoading(true);
    setSelectedSlot('');
    api
      .get('/appointments/slots', { params: { doctorId: selectedDoctor, date: selectedDate } })
      .then(({ data }) => {
        if (!cancelled) setSlots(data.slots || []);
      })
      .catch(() => {
        if (!cancelled) setSlots([]);
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedDoctor, selectedDate]);

  // Load slots when rescheduling
  useEffect(() => {
    if (!rescheduleTarget || !rescheduleDate) return;
    let cancelled = false;
    api
      .get('/appointments/slots', {
        params: { doctorId: rescheduleTarget.doctorId._id, date: rescheduleDate },
      })
      .then(({ data }) => {
        if (!cancelled) setRescheduleSlots(data.slots || []);
      })
      .catch(() => {
        if (!cancelled) setRescheduleSlots([]);
      });
    return () => {
      cancelled = true;
    };
  }, [rescheduleTarget, rescheduleDate]);

  const handleBookAppointment = async (e) => {
    e.preventDefault();
    if (!selectedDept || !selectedDoctor || !selectedDate || !selectedSlot) {
      setFeedback({ type: 'error', text: 'Please complete all booking steps and pick a slot.' });
      return;
    }
    setBookingBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.post('/appointments', {
        departmentId: selectedDept,
        doctorId: selectedDoctor,
        appointmentDate: selectedDate,
        slotTime: selectedSlot,
        reasonForVisit: reason || 'General OPD Consultation',
      });
      setFeedback({
        type: 'success',
        text: `Appointment confirmed! Your token is ${data.appointment.tokenNumber}.`,
      });
      setSelectedSlot('');
      setReason('');
      await fetchPatientData();
      setActiveTab('appointments');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Booking failed.',
      });
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelAppointment = async (id, tokenNumber) => {
    setFeedback({ type: '', text: '' });
    try {
      await api.patch(`/appointments/${id}/cancel`);
      setFeedback({ type: 'success', text: `Appointment ${tokenNumber} cancelled.` });
      await fetchPatientData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Unable to cancel appointment.',
      });
    }
  };

  const openReschedule = (appt) => {
    setRescheduleTarget(appt);
    setRescheduleDate(appt.appointmentDate);
    setRescheduleSlot('');
  };

  const handleRescheduleSubmit = async (e) => {
    e.preventDefault();
    if (!rescheduleTarget || !rescheduleDate || !rescheduleSlot) return;
    setRescheduleBusy(true);
    try {
      const { data } = await api.patch(`/appointments/${rescheduleTarget._id}/reschedule`, {
        appointmentDate: rescheduleDate,
        slotTime: rescheduleSlot,
      });
      setFeedback({
        type: 'success',
        text: `Rescheduled token ${data.appointment.tokenNumber} to ${rescheduleDate} at ${rescheduleSlot}.`,
      });
      setRescheduleTarget(null);
      await fetchPatientData();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to reschedule.',
      });
    } finally {
      setRescheduleBusy(false);
    }
  };

  const filteredDoctors = selectedDept
    ? doctors.filter((d) => String(d.departmentId?._id || d.departmentId) === String(selectedDept))
    : doctors;

  const navItems = [
    { id: 'live', label: 'Live Queue', icon: Activity },
    { id: 'book', label: 'Book Appointment', icon: CalendarPlus },
    { id: 'appointments', label: 'My Appointments', icon: CalendarClock },
    { id: 'board', label: 'Hospital Live Board', icon: LayoutGrid },
  ];

  return (
    <Layout
      title="Patient Queue Portal"
      subtitle="Track your live OPD token, real-time wait estimate, and appointments without waiting blindly."
      navItems={navItems}
      activeTab={activeTab}
      onTabChange={setActiveTab}
    >
      {feedback.text && (
        <div
          className={`mb-5 p-3.5 rounded-xl border text-sm font-medium flex items-center justify-between ${
            feedback.type === 'error'
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span>{feedback.text}</span>
          <button
            onClick={() => setFeedback({ type: '', text: '' })}
            className="text-xs underline ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* TAB 1: LIVE QUEUE DASHBOARD */}
          {activeTab === 'live' && (
            <div className="space-y-6">
              {!liveData ? (
                <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center shadow-sm">
                  <Activity className="w-10 h-10 text-teal-600 mx-auto mb-3" />
                  <h2 className="text-lg font-bold text-slate-900">No Active Appointment Today</h2>
                  <p className="text-sm text-slate-500 mt-1 max-w-md mx-auto">
                    Book an OPD consultation to receive a live queue token and real-time wait estimation.
                  </p>
                  <button
                    onClick={() => setActiveTab('book')}
                    className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
                  >
                    <CalendarPlus className="w-4 h-4" />
                    Book Appointment
                  </button>
                </div>
              ) : (
                <>
                  {/* Hero Live Token Card */}
                  <div className="bg-slate-900 text-white rounded-3xl p-6 sm:p-8 shadow-lg relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-72 h-72 bg-teal-500/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/3 pointer-events-none" />

                    <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-800">
                      <div>
                        <div className="flex items-center gap-2.5">
                          <span className="text-xs font-semibold uppercase tracking-widest text-teal-400">
                            {liveData.departmentName}
                          </span>
                          <span className="text-slate-600">•</span>
                          <span className="text-xs text-slate-300 flex items-center gap-1">
                            <MapPin className="w-3.5 h-3.5 text-slate-400" />
                            Room {liveData.roomNumber} ({liveData.floor})
                          </span>
                        </div>
                        <h2 className="text-xl sm:text-2xl font-bold mt-1 flex items-center gap-2">
                          <Stethoscope className="w-5 h-5 text-teal-400" />
                          {liveData.doctorName}
                        </h2>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <div className="bg-slate-800/90 px-3 py-1.5 rounded-xl flex items-center gap-2">
                          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                            Doctor:
                          </span>
                          <DoctorStatusBadge status={liveData.doctorStatus} />
                        </div>
                        <div className="bg-slate-800/90 px-3 py-1.5 rounded-xl flex items-center gap-2">
                          <span className="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">
                            Status:
                          </span>
                          <AppointmentStatusBadge status={liveData.status} />
                        </div>
                      </div>
                    </div>

                    {/* 4 Primary Queue KPIs */}
                    <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mt-6">
                      <div className="bg-teal-600/20 border border-teal-500/40 rounded-2xl p-4 sm:p-5">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-teal-300">
                          Your Token
                        </p>
                        <p className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums mt-2 tracking-tight text-white">
                          {liveData.tokenNumber}
                        </p>
                        <p className="text-xs text-teal-200/80 mt-1">
                          {liveData.appointmentDate} · {liveData.slotTime}
                        </p>
                      </div>

                      <div className="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 sm:p-5">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                          Current Token
                        </p>
                        <p className="text-3xl sm:text-4xl font-extrabold font-mono tabular-nums mt-2 tracking-tight text-emerald-400">
                          {liveData.currentToken || '—'}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          {liveData.currentToken ? 'Currently in consultation' : 'Ready for next patient'}
                        </p>
                      </div>

                      <div className="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 sm:p-5">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                          Patients Ahead
                        </p>
                        <p className="text-3xl sm:text-4xl font-extrabold tabular-nums mt-2 text-white">
                          {liveData.status === 'In Consultation' ? 0 : liveData.patientsAhead ?? 0}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Queue Position #{liveData.queuePosition ?? '—'}
                        </p>
                      </div>

                      <div className="bg-slate-800/70 border border-slate-700/80 rounded-2xl p-4 sm:p-5">
                        <p className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                          Estimated Wait
                        </p>
                        <p className="text-3xl sm:text-4xl font-extrabold tabular-nums mt-2 text-amber-300">
                          {liveData.status === 'In Consultation'
                            ? 'NOW'
                            : `${liveData.estimatedWaitMinutes ?? 0} MIN`}
                        </p>
                        <p className="text-xs text-slate-400 mt-1">
                          Avg {liveData.avgConsultMinutes} min / consultation
                        </p>
                      </div>
                    </div>

                    {liveData.reassignedFromDoctorId && (
                      <div className="mt-4 px-4 py-2.5 rounded-xl bg-teal-500/15 border border-teal-400/30 text-xs text-teal-200">
                        QueueLess Optimizer balanced your appointment to {liveData.doctorName} to minimize your wait time.
                      </div>
                    )}
                  </div>

                  {/* Live Queue Progress Strip */}
                  <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                    <div className="flex items-center justify-between mb-4">
                      <div>
                        <h3 className="font-bold text-slate-900 text-base">
                          Live Doctor Queue Progression
                        </h3>
                        <p className="text-xs text-slate-500">
                          Updates automatically via Socket.IO as patients finish consultation.
                        </p>
                      </div>
                      <button
                        onClick={fetchPatientData}
                        className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-3 py-1.5 rounded-lg border border-slate-200"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        Sync
                      </button>
                    </div>

                    {!liveData.liveBoard || liveData.liveBoard.length === 0 ? (
                      <p className="text-sm text-slate-500 py-4">
                        No patients currently checked into this queue.
                      </p>
                    ) : (
                      <div className="flex items-center gap-3 overflow-x-auto pb-2">
                        {liveData.liveBoard.map((item) => {
                          const isMine = item.tokenNumber === liveData.tokenNumber;
                          const isCurrent = item.status === 'In Consultation';
                          return (
                            <div
                              key={item._id}
                              className={`min-w-[140px] rounded-xl p-3 border transition ${
                                isMine
                                  ? 'bg-teal-50 border-teal-400 ring-2 ring-teal-500/20'
                                  : isCurrent
                                  ? 'bg-emerald-50 border-emerald-300'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between">
                                <span className="font-mono font-bold text-sm tabular-nums text-slate-900">
                                  {item.tokenNumber}
                                </span>
                                <PriorityBadge priority={item.priority} />
                              </div>
                              <p className="text-[11px] font-medium mt-1.5 text-slate-600">
                                {isCurrent
                                  ? 'In Consultation'
                                  : isMine
                                  ? 'Your Token'
                                  : `Pos #${item.queuePosition}`}
                              </p>
                              <p className="text-[11px] text-slate-400 mt-0.5 tabular-nums">
                                {isCurrent ? 'Now serving' : `~${item.estimatedWaitMinutes} min`}
                              </p>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}

          {/* TAB 2: BOOK APPOINTMENT */}
          {activeTab === 'book' && (
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm max-w-4xl">
              <h2 className="text-lg font-bold text-slate-900">Book OPD Appointment</h2>
              <p className="text-sm text-slate-500 mt-0.5">
                Choose department, doctor, date, and an open time slot to receive an instant token.
              </p>

              <form onSubmit={handleBookAppointment} className="mt-6 space-y-6">
                {/* Step 1: Department */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    1. Select Department
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {departments.map((dept) => {
                      const active = selectedDept === dept._id;
                      return (
                        <button
                          key={dept._id}
                          type="button"
                          onClick={() => {
                            setSelectedDept(dept._id);
                            setSelectedDoctor('');
                            setSelectedSlot('');
                          }}
                          className={`text-left p-3.5 rounded-xl border transition ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/20'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <span className="text-[11px] font-mono font-bold text-teal-700">
                            {dept.code}
                          </span>
                          <p className="font-semibold text-sm text-slate-900 mt-0.5">{dept.name}</p>
                          <p className="text-[11px] text-slate-500 mt-1">{dept.floor}</p>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 2: Doctor */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    2. Select Doctor
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    {filteredDoctors.map((doc) => {
                      const active = selectedDoctor === doc._id;
                      return (
                        <button
                          key={doc._id}
                          type="button"
                          onClick={() => setSelectedDoctor(doc._id)}
                          className={`text-left p-4 rounded-xl border transition flex items-start justify-between gap-3 ${
                            active
                              ? 'border-teal-600 bg-teal-50/70 ring-2 ring-teal-500/20'
                              : 'border-slate-200 hover:border-slate-300 bg-white'
                          }`}
                        >
                          <div>
                            <p className="font-bold text-sm text-slate-900">
                              {doc.userId?.fullName}
                            </p>
                            <p className="text-xs text-slate-500 mt-0.5">
                              {doc.specialization} · Room {doc.roomNumber}
                            </p>
                            <p className="text-[11px] text-slate-500 mt-1.5 flex items-center gap-3">
                              <span className="flex items-center gap-1">
                                <Users className="w-3.5 h-3.5 text-slate-400" />
                                {doc.activeQueueCount || 0} in queue
                              </span>
                              <span className="flex items-center gap-1">
                                <Clock className="w-3.5 h-3.5 text-slate-400" />
                                ~{doc.avgConsultMinutes}m avg
                              </span>
                            </p>
                          </div>
                          <DoctorStatusBadge status={doc.status} />
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Step 3: Date & Slots */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                      3. Select Date
                    </label>
                    <input
                      type="date"
                      min={new Date().toISOString().split('T')[0]}
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                      Reason for Visit (Optional)
                    </label>
                    <input
                      type="text"
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      placeholder="e.g. Follow-up blood pressure check"
                      className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Step 4: Available Slots */}
                <div>
                  <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 mb-2">
                    4. Available Time Slots
                  </label>
                  {!selectedDoctor ? (
                    <p className="text-xs text-slate-500 p-4 rounded-xl bg-slate-50 border border-slate-200">
                      Select a doctor above to view available time slots.
                    </p>
                  ) : slotsLoading ? (
                    <p className="text-xs text-slate-500 p-4">Loading slots...</p>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-6 md:grid-cols-8 gap-2">
                      {slots.map((s) => (
                        <button
                          key={s.time}
                          type="button"
                          disabled={!s.available}
                          onClick={() => setSelectedSlot(s.time)}
                          className={`py-2 px-2 rounded-lg text-xs font-mono font-semibold border transition ${
                            !s.available
                              ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed line-through'
                              : selectedSlot === s.time
                              ? 'bg-teal-600 text-white border-teal-600 shadow-sm'
                              : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                          }`}
                        >
                          {s.time}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={bookingBusy || !selectedSlot}
                    className="px-6 py-3 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center gap-2 transition shadow-sm"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    {bookingBusy ? 'Confirming...' : 'Confirm Appointment'}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* TAB 3: MY APPOINTMENTS */}
          {activeTab === 'appointments' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-bold text-slate-900">My Appointments</h2>
                <button
                  onClick={() => setActiveTab('book')}
                  className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-teal-600 text-white hover:bg-teal-700"
                >
                  + New Booking
                </button>
              </div>
              {appointments.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  You have no appointments yet.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {appointments.map((appt) => {
                    const eligible = ['Scheduled', 'Checked-In', 'Waiting'].includes(appt.status);
                    return (
                      <div
                        key={appt._id}
                        className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-slate-50/70 transition"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-sm px-2.5 py-0.5 rounded-lg bg-slate-900 text-white">
                              {appt.tokenNumber}
                            </span>
                            <AppointmentStatusBadge status={appt.status} />
                            <PriorityBadge priority={appt.priority} />
                            {appt.currentServingToken && (
                              <span className="text-xs font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded">
                                Serving: {appt.currentServingToken}
                              </span>
                            )}
                          </div>
                          <p className="font-semibold text-slate-900 text-sm">
                            {appt.doctorId?.userId?.fullName} ·{' '}
                            <span className="text-slate-500 font-normal">
                              {appt.departmentId?.name} (Room {appt.doctorId?.roomNumber})
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">
                            Date: <strong>{appt.appointmentDate}</strong> · Slot:{' '}
                            <strong>{appt.slotTime}</strong> · Reason: {appt.reasonForVisit}
                          </p>
                        </div>

                        <div className="flex items-center gap-2 shrink-0">
                          {eligible && (
                            <>
                              <button
                                onClick={() => openReschedule(appt)}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                              >
                                Reschedule
                              </button>
                              <button
                                onClick={() => handleCancelAppointment(appt._id, appt.tokenNumber)}
                                className="px-3 py-1.5 rounded-lg border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-50 inline-flex items-center gap-1"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                Cancel
                              </button>
                            </>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* TAB 4: HOSPITAL LIVE BOARD */}
          {activeTab === 'board' && (
            <LiveQueueBoard highlightToken={liveData?.tokenNumber || ''} />
          )}
        </>
      )}

      {/* Reschedule Modal */}
      {rescheduleTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                Reschedule {rescheduleTarget.tokenNumber}
              </h3>
              <button
                onClick={() => setRescheduleTarget(null)}
                className="text-sm text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Doctor: {rescheduleTarget.doctorId?.userId?.fullName} ({rescheduleTarget.departmentId?.name})
            </p>
            <form onSubmit={handleRescheduleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">New Date</label>
                <input
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  value={rescheduleDate}
                  onChange={(e) => {
                    setRescheduleDate(e.target.value);
                    setRescheduleSlot('');
                  }}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select New Slot
                </label>
                <div className="grid grid-cols-4 sm:grid-cols-5 gap-2 max-h-48 overflow-y-auto">
                  {rescheduleSlots.map((s) => (
                    <button
                      key={s.time}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setRescheduleSlot(s.time)}
                      className={`py-1.5 rounded-lg text-xs font-mono border ${
                        !s.available
                          ? 'bg-slate-100 text-slate-400 cursor-not-allowed line-through'
                          : rescheduleSlot === s.time
                          ? 'bg-teal-600 text-white border-teal-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-teal-400'
                      }`}
                    >
                      {s.time}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setRescheduleTarget(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!rescheduleSlot || rescheduleBusy}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  {rescheduleBusy ? 'Saving...' : 'Confirm Reschedule'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
