import { useState, useEffect, useCallback } from 'react';
import {
  Stethoscope,
  Play,
  CheckCircle2,
  Clock,
  Users,
  UserX,
  Coffee,
  Activity,
} from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import Layout from '../components/Layout';
import {
  DoctorStatusBadge,
  PriorityBadge,
  AppointmentStatusBadge,
} from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';

const DOCTOR_STATUS_OPTIONS = [
  'Available',
  'In Consultation',
  'On Break',
  'Busy',
  'Emergency',
  'Offline',
];

export default function DoctorDashboard() {
  const { socket } = useSocket();
  const [loading, setLoading] = useState(true);
  const [dashboard, setDashboard] = useState(null);
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const fetchDashboard = useCallback(async () => {
    try {
      const { data } = await api.get('/doctor/dashboard');
      setDashboard(data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load doctor dashboard.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  // Real-time Socket.IO subscription
  useEffect(() => {
    if (!socket || !dashboard?.doctor?._id) return;
    socket.emit('join:doctor', dashboard.doctor._id);

    const onUpdate = () => fetchDashboard();
    socket.on('queue:updated', onUpdate);
    socket.on('doctor:status_changed', onUpdate);
    socket.on('emergency:alert', onUpdate);

    return () => {
      socket.emit('leave:doctor', dashboard.doctor._id);
      socket.off('queue:updated', onUpdate);
      socket.off('doctor:status_changed', onUpdate);
      socket.off('emergency:alert', onUpdate);
    };
  }, [socket, dashboard?.doctor?._id, fetchDashboard]);

  // Live consultation timer
  useEffect(() => {
    const startedAt = dashboard?.currentPatient?.consultStartTime;
    if (!startedAt) {
      setElapsedSec(0);
      return;
    }
    const updateTimer = () => {
      setElapsedSec(Math.max(0, Math.floor((Date.now() - new Date(startedAt).getTime()) / 1000)));
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [dashboard?.currentPatient?.consultStartTime]);

  const handleStatusChange = async (newStatus) => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.patch('/doctor/status', { status: newStatus });
      setFeedback({ type: 'success', text: data.message });
      await fetchDashboard();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Status update failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCallNext = async () => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.post('/doctor/call-next');
      setFeedback({ type: 'success', text: data.message });
      setNotes('');
      await fetchDashboard();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to call next patient.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCompleteCurrent = async () => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.post('/doctor/complete-current', { notes });
      setFeedback({ type: 'success', text: data.message });
      setNotes('');
      await fetchDashboard();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to complete consultation.' });
    } finally {
      setBusy(false);
    }
  };

  const handleNoShow = async (id) => {
    setBusy(true);
    try {
      const { data } = await api.patch(`/doctor/appointments/${id}/no-show`);
      setFeedback({ type: 'success', text: data.message });
      await fetchDashboard();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Action failed.' });
    } finally {
      setBusy(false);
    }
  };

  const formatTimer = (sec) => {
    const m = String(Math.floor(sec / 60)).padStart(2, '0');
    const s = String(sec % 60).padStart(2, '0');
    return `${m}:${s}`;
  };

  const doc = dashboard?.doctor;
  const current = dashboard?.currentPatient;
  const waiting = dashboard?.waitingQueue || [];
  const completed = dashboard?.completedToday || [];
  const avgSec = (doc?.avgConsultMinutes || 8) * 60;
  const isOvertime = elapsedSec > avgSec;

  return (
    <Layout
      title={doc ? `${doc.userId?.fullName} — Consultation Console` : 'Doctor Console'}
      subtitle={
        doc
          ? `${doc.departmentId?.name} · Room ${doc.roomNumber} · Calibrated Avg: ${doc.avgConsultMinutes} min`
          : 'Manage your live OPD queue and consultation flow.'
      }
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
          <button onClick={() => setFeedback({ type: '', text: '' })} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-6">
          {/* Status & KPI Control Strip */}
          <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <DoctorStatusBadge status={doc?.status} />
              <div className="flex flex-wrap gap-1.5">
                {DOCTOR_STATUS_OPTIONS.map((st) => (
                  <button
                    key={st}
                    disabled={busy || doc?.status === st}
                    onClick={() => handleStatusChange(st)}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition ${
                      doc?.status === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-5 text-xs">
              <div className="flex items-center gap-1.5 text-slate-600">
                <Users className="w-4 h-4 text-amber-500" />
                <span>
                  <strong className="text-slate-900 text-sm">{waiting.length}</strong> waiting
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <CheckCircle2 className="w-4 h-4 text-emerald-500" />
                <span>
                  <strong className="text-slate-900 text-sm">{completed.length}</strong> completed
                </span>
              </div>
              <div className="flex items-center gap-1.5 text-slate-600">
                <Clock className="w-4 h-4 text-teal-600" />
                <span>
                  Avg <strong className="text-slate-900 text-sm">{doc?.avgConsultMinutes}m</strong>
                </span>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Active Consultation Panel */}
            <div className="lg:col-span-1 space-y-4">
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-widest text-teal-400">
                    Active Consultation
                  </span>
                  {current && (
                    <span
                      className={`font-mono text-xs font-bold px-2.5 py-1 rounded-lg tabular-nums ${
                        isOvertime
                          ? 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                          : 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/40'
                      }`}
                    >
                      {formatTimer(elapsedSec)} / {doc?.avgConsultMinutes}:00
                    </span>
                  )}
                </div>

                {!current ? (
                  <div className="py-8 text-center">
                    <Stethoscope className="w-9 h-9 text-slate-600 mx-auto mb-2" />
                    <p className="text-sm text-slate-300 font-medium">No active patient in room</p>
                    <p className="text-xs text-slate-400 mt-1">
                      {waiting.length > 0
                        ? `${waiting.length} patient(s) ready in waiting queue.`
                        : 'Waiting queue is currently empty.'}
                    </p>
                    <button
                      onClick={handleCallNext}
                      disabled={busy || waiting.length === 0}
                      className="mt-5 w-full py-2.5 px-4 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-40 text-slate-950 font-bold text-sm inline-flex items-center justify-center gap-2 transition"
                    >
                      <Play className="w-4 h-4" />
                      Call Next Patient
                    </button>
                  </div>
                ) : (
                  <div className="mt-4 space-y-4">
                    <div className="flex items-center justify-between">
                      <span className="text-3xl font-extrabold font-mono text-white">
                        {current.tokenNumber}
                      </span>
                      <PriorityBadge priority={current.priority} />
                    </div>

                    <div className="bg-slate-800/80 rounded-xl p-3.5 space-y-1">
                      <p className="font-bold text-base text-white">
                        {current.patientId?.fullName}
                      </p>
                      <p className="text-xs text-slate-300">
                        {current.patientId?.age ?? '—'} yrs · {current.patientId?.gender} ·{' '}
                        {current.patientId?.phone}
                      </p>
                      <p className="text-xs text-teal-300 pt-1">
                        Visit reason: {current.reasonForVisit}
                      </p>
                      {current.emergencyNotes && (
                        <p className="text-xs text-rose-300 font-medium">
                          Triage: {current.emergencyNotes}
                        </p>
                      )}
                    </div>

                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-semibold mb-1">
                        Consultation Notes (Optional)
                      </label>
                      <textarea
                        rows={2}
                        value={notes}
                        onChange={(e) => setNotes(e.target.value)}
                        placeholder="Quick clinical summary or follow-up..."
                        className="w-full rounded-xl bg-slate-800 border border-slate-700 text-xs text-white px-3 py-2 focus:outline-none focus:ring-2 focus:ring-teal-500"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <button
                        onClick={handleCompleteCurrent}
                        disabled={busy}
                        className="py-2.5 px-3 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <CheckCircle2 className="w-4 h-4" />
                        Complete
                      </button>
                      <button
                        onClick={handleCallNext}
                        disabled={busy}
                        className="py-2.5 px-3 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-bold text-xs inline-flex items-center justify-center gap-1.5"
                      >
                        <Play className="w-4 h-4" />
                        Complete &amp; Next
                      </button>
                    </div>
                  </div>
                )}
              </div>

              {/* Completed Today */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <h3 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-2">
                  <Activity className="w-4 h-4 text-teal-600" />
                  Completed Today ({completed.length})
                </h3>
                {completed.length === 0 ? (
                  <p className="text-xs text-slate-400">No consultations completed yet today.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {completed.map((c) => (
                      <div
                        key={c._id}
                        className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                      >
                        <div>
                          <span className="font-mono font-bold text-slate-900">
                            {c.tokenNumber}
                          </span>{' '}
                          <span className="text-slate-600">· {c.patientId?.fullName}</span>
                        </div>
                        <span className="font-mono text-slate-500">
                          {c.actualDurationMinutes ?? doc?.avgConsultMinutes}m
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Waiting Queue */}
            <div className="lg:col-span-2 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-slate-900">Live Waiting Queue</h2>
                  <p className="text-xs text-slate-500">
                    Ordered by triage priority (Emergency → Urgent → Normal) and check-in sequence.
                  </p>
                </div>
                {waiting.length > 0 && !current && (
                  <button
                    onClick={handleCallNext}
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    Call Next ({waiting[0]?.tokenNumber})
                  </button>
                )}
              </div>

              {waiting.length === 0 ? (
                <div className="p-12 text-center">
                  <Coffee className="w-8 h-8 text-slate-300 mx-auto mb-2" />
                  <p className="text-sm text-slate-500 font-medium">
                    No patients currently waiting in your queue.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {waiting.map((w, idx) => (
                    <div
                      key={w._id}
                      className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                        w.priority === 'Emergency'
                          ? 'bg-rose-50/70'
                          : idx === 0
                          ? 'bg-teal-50/40'
                          : ''
                      }`}
                    >
                      <div className="flex items-start gap-3">
                        <div className="w-8 h-8 rounded-lg bg-slate-900 text-white font-mono text-xs font-bold flex items-center justify-center shrink-0">
                          #{idx + 1}
                        </div>
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-bold text-sm text-slate-900">
                              {w.tokenNumber}
                            </span>
                            <PriorityBadge priority={w.priority} />
                            <AppointmentStatusBadge status={w.status} />
                            {idx === 0 && (
                              <span className="text-[10px] font-bold uppercase tracking-wider text-teal-700 bg-teal-100 px-2 py-0.5 rounded">
                                Next Up
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-slate-800 mt-0.5">
                            {w.patientId?.fullName}{' '}
                            <span className="text-xs font-normal text-slate-500">
                              ({w.patientId?.age ?? '—'}y {w.patientId?.gender})
                            </span>
                          </p>
                          <p className="text-xs text-slate-500">{w.reasonForVisit}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0">
                        <div className="text-right">
                          <p className="text-xs font-semibold text-slate-700 tabular-nums">
                            ~{w.estimatedWaitMinutes} min wait
                          </p>
                          <p className="text-[11px] text-slate-400">Slot: {w.slotTime}</p>
                        </div>
                        <button
                          onClick={() => handleNoShow(w._id)}
                          disabled={busy}
                          className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-600 hover:bg-orange-50 hover:text-orange-700 hover:border-orange-200 inline-flex items-center gap-1"
                        >
                          <UserX className="w-3.5 h-3.5" />
                          No-Show
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
