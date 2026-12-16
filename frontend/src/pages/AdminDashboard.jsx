import { useState, useEffect, useCallback } from 'react';
import {
  Gauge,
  Sparkles,
  ArrowRightLeft,
  Users,
  Clock,
  AlertTriangle,
  Building2,
  UserPlus,
  History,
  CheckCircle2,
} from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import Layout from '../components/Layout';
import { DoctorStatusBadge, LoadLevelBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';

export default function AdminDashboard() {
  const { socket } = useSocket();
  const [activeTab, setActiveTab] = useState('optimizer');
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Manual Reassign Modal
  const [reassignSource, setReassignSource] = useState(null);
  const [selectedAppts, setSelectedAppts] = useState([]);
  const [targetDoctorId, setTargetDoctorId] = useState('');

  // New Department Form
  const [newDept, setNewDept] = useState({
    name: '',
    code: '',
    floor: '1st Floor',
    defaultConsultMinutes: 8,
    description: '',
  });

  // New Doctor Form
  const [newDoc, setNewDoc] = useState({
    fullName: '',
    email: '',
    phone: '',
    password: 'Password@123',
    departmentId: '',
    specialization: '',
    qualification: 'MD',
    roomNumber: '',
    avgConsultMinutes: 8,
  });

  const fetchWorkload = useCallback(async () => {
    try {
      const res = await api.get('/admin/workload');
      setData(res.data);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load hospital workload metrics.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchWorkload();
  }, [fetchWorkload]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => fetchWorkload();
    socket.on('workload:updated', onUpdate);
    socket.on('queue:updated', onUpdate);
    socket.on('doctor:status_changed', onUpdate);
    return () => {
      socket.off('workload:updated', onUpdate);
      socket.off('queue:updated', onUpdate);
      socket.off('doctor:status_changed', onUpdate);
    };
  }, [socket, fetchWorkload]);

  const handleAutoBalance = async () => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const res = await api.post('/admin/optimize/auto-balance');
      setFeedback({ type: 'success', text: res.data.message });
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Auto-balance failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleApplyRecommendation = async (rec) => {
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const appointmentIds = rec.suggestedAppointments.map((a) => a._id);
      const res = await api.post('/admin/optimize/reassign', {
        appointmentIds,
        toDoctorId: rec.toDoctor.doctorId,
      });
      setFeedback({
        type: 'success',
        text: `${res.data.message} Estimated ${rec.estimatedMinutesSaved} patient-minutes saved!`,
      });
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Reassignment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleManualReassign = async (e) => {
    e.preventDefault();
    if (selectedAppts.length === 0 || !targetDoctorId) return;
    setBusy(true);
    try {
      const res = await api.post('/admin/optimize/reassign', {
        appointmentIds: selectedAppts,
        toDoctorId: targetDoctorId,
      });
      setFeedback({ type: 'success', text: res.data.message });
      setReassignSource(null);
      setSelectedAppts([]);
      setTargetDoctorId('');
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Reassignment failed.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDept = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/admin/departments', newDept);
      setFeedback({ type: 'success', text: res.data.message });
      setNewDept({ name: '', code: '', floor: '1st Floor', defaultConsultMinutes: 8, description: '' });
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to add department.' });
    } finally {
      setBusy(false);
    }
  };

  const handleCreateDoctor = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api.post('/admin/doctors', newDoc);
      setFeedback({ type: 'success', text: res.data.message });
      setNewDoc({
        fullName: '',
        email: '',
        phone: '',
        password: 'Password@123',
        departmentId: '',
        specialization: '',
        qualification: 'MD',
        roomNumber: '',
        avgConsultMinutes: 8,
      });
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to add doctor.' });
    } finally {
      setBusy(false);
    }
  };

  const handleDoctorQuickUpdate = async (doctorId, patch) => {
    try {
      await api.patch(`/admin/doctors/${doctorId}`, patch);
      await fetchWorkload();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Update failed.' });
    }
  };

  const kpis = data?.kpis || {};
  const doctors = data?.doctors || [];
  const recommendations = data?.recommendations || [];
  const departments = data?.departments || [];
  const logs = data?.logs || [];

  const navItems = [
    {
      id: 'optimizer',
      label: 'Workload Optimizer',
      icon: Gauge,
      badge: recommendations.length,
    },
    { id: 'manage', label: 'Departments & Doctors', icon: Building2 },
    { id: 'logs', label: 'Optimization Audit', icon: History },
  ];

  return (
    <Layout
      title="Hospital Operations & Workload Optimizer"
      subtitle="Monitor live OPD capacity, detect queue imbalances, and rebalance doctor workloads in one click."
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
          <button onClick={() => setFeedback({ type: '', text: '' })} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {loading ? (
        <LoadingSpinner />
      ) : (
        <>
          {/* KPI Bar */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4 mb-6">
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Waiting Patients
              </p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {kpis.totalWaiting ?? 0}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                In Consultation
              </p>
              <p className="text-2xl font-extrabold text-teal-600 mt-1 tabular-nums">
                {kpis.totalInConsultation ?? 0}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Completed Today
              </p>
              <p className="text-2xl font-extrabold text-emerald-600 mt-1 tabular-nums">
                {kpis.totalCompleted ?? 0}
              </p>
            </div>
            <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Avg Hospital Wait
              </p>
              <p className="text-2xl font-extrabold text-slate-900 mt-1 tabular-nums">
                {kpis.avgHospitalWaitMinutes ?? 0}m
              </p>
            </div>
            <div
              className={`p-4 rounded-2xl border shadow-sm ${
                kpis.overloadedDoctorsCount > 0
                  ? 'bg-rose-50 border-rose-200'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-600">
                Overloaded Doctors
              </p>
              <p
                className={`text-2xl font-extrabold mt-1 tabular-nums ${
                  kpis.overloadedDoctorsCount > 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {kpis.overloadedDoctorsCount ?? 0}
              </p>
            </div>
          </div>

          {activeTab === 'optimizer' && (
            <div className="space-y-6">
              {/* Smart Optimization Recommendations */}
              <div className="bg-slate-900 text-white rounded-2xl p-6 shadow-md">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-teal-400 text-xs font-bold uppercase tracking-widest">
                      <Sparkles className="w-4 h-4" />
                      Workload Optimization Engine
                    </div>
                    <h2 className="text-lg font-bold mt-1">
                      {recommendations.length > 0
                        ? `${recommendations.length} Queue Imbalance(s) Detected`
                        : 'All OPD Queues Are Balanced'}
                    </h2>
                  </div>

                  {recommendations.length > 0 && (
                    <button
                      onClick={handleAutoBalance}
                      disabled={busy}
                      className="px-5 py-2.5 rounded-xl bg-teal-500 hover:bg-teal-400 disabled:opacity-50 text-slate-950 font-bold text-sm inline-flex items-center gap-2 transition shrink-0"
                    >
                      <ArrowRightLeft className="w-4 h-4" />
                      {busy ? 'Optimizing...' : 'Auto-Balance All Queues'}
                    </button>
                  )}
                </div>

                {recommendations.length === 0 ? (
                  <div className="mt-4 p-4 rounded-xl bg-slate-800/70 border border-slate-700 text-sm text-slate-300 flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    No significant department bottlenecks detected right now.
                  </div>
                ) : (
                  <div className="mt-5 grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {recommendations.map((rec) => (
                      <div
                        key={rec.id}
                        className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 flex flex-col justify-between gap-4"
                      >
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-bold text-teal-300">
                              {rec.departmentCode} · {rec.departmentName}
                            </span>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-xs font-bold">
                              Save ~{rec.estimatedMinutesSaved} total mins
                            </span>
                          </div>
                          <p className="text-xs text-slate-300 mt-2 leading-relaxed">{rec.reason}</p>
                          <div className="mt-3 flex flex-wrap items-center gap-1.5">
                            <span className="text-[11px] text-slate-400">Move tokens:</span>
                            {rec.suggestedAppointments.map((a) => (
                              <span
                                key={a._id}
                                className="px-2 py-0.5 rounded bg-slate-900 border border-slate-600 font-mono text-xs text-white"
                              >
                                {a.tokenNumber}
                              </span>
                            ))}
                          </div>
                        </div>

                        <div className="flex items-center justify-between pt-3 border-t border-slate-700">
                          <span className="text-xs text-slate-400">
                            {rec.fromDoctor.doctorName} →{' '}
                            <strong className="text-white">{rec.toDoctor.doctorName}</strong>
                          </span>
                          <button
                            onClick={() => handleApplyRecommendation(rec)}
                            disabled={busy}
                            className="px-3.5 py-1.5 rounded-lg bg-teal-500 hover:bg-teal-400 text-slate-950 font-bold text-xs"
                          >
                            Apply Optimization
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Doctor Workload Matrix */}
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
                <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                  <div>
                    <h3 className="font-bold text-slate-900">Doctor Workload Matrix</h3>
                    <p className="text-xs text-slate-500">
                      Real-time queue depth, backlog duration, and capacity load score per doctor.
                    </p>
                  </div>
                </div>
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                      <th className="py-3 px-4">Doctor</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Load Level</th>
                      <th className="py-3 px-4">Workload Score</th>
                      <th className="py-3 px-4">Waiting / Done</th>
                      <th className="py-3 px-4">Queue Backlog</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 text-sm">
                    {doctors.map((d) => (
                      <tr key={d.doctorId} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{d.doctorName}</p>
                          <p className="text-xs text-slate-500">
                            {d.departmentName} · Room {d.roomNumber} · Avg {d.avgConsultMinutes}m
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <DoctorStatusBadge status={d.status} />
                        </td>
                        <td className="py-3.5 px-4">
                          <LoadLevelBadge level={d.loadLevel} />
                        </td>
                        <td className="py-3.5 px-4 w-44">
                          <div className="flex items-center gap-2">
                            <div className="flex-1 h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  d.loadLevel === 'Overloaded'
                                    ? 'bg-rose-500'
                                    : d.loadLevel === 'Moderate'
                                    ? 'bg-amber-500'
                                    : 'bg-emerald-500'
                                }`}
                                style={{ width: `${Math.min(100, d.workloadScore)}%` }}
                              />
                            </div>
                            <span className="text-xs font-mono font-bold text-slate-700 tabular-nums">
                              {d.workloadScore}
                            </span>
                          </div>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-xs">
                          <span className="inline-flex items-center gap-1 font-semibold text-slate-900">
                            <Users className="w-3.5 h-3.5 text-slate-400" />
                            {d.waitingCount}
                          </span>{' '}
                          <span className="text-slate-400">/ {d.completedCount} done</span>
                        </td>
                        <td className="py-3.5 px-4 tabular-nums text-xs font-semibold text-slate-700">
                          <span className="inline-flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5 text-slate-400" />
                            {d.totalQueueWaitMinutes} mins
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <button
                            disabled={d.waitingCount === 0}
                            onClick={() => {
                              setReassignSource(d);
                              setSelectedAppts([]);
                              const candidateTarget = doctors.find(
                                (other) =>
                                  other.doctorId !== d.doctorId &&
                                  other.departmentId === d.departmentId &&
                                  other.status !== 'Offline'
                              );
                              setTargetDoctorId(candidateTarget?.doctorId || '');
                            }}
                            className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          >
                            Reassign Queue
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* TAB 2: DEPARTMENTS & DOCTORS MANAGEMENT */}
          {activeTab === 'manage' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Create Department */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-teal-600" />
                  Add OPD Department
                </h3>
                <form onSubmit={handleCreateDept} className="mt-4 space-y-3">
                  <div className="grid grid-cols-3 gap-3">
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Department Name
                      </label>
                      <input
                        type="text"
                        required
                        value={newDept.name}
                        onChange={(e) => setNewDept({ ...newDept, name: e.target.value })}
                        placeholder="e.g. Dermatology"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Token Code
                      </label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={newDept.code}
                        onChange={(e) =>
                          setNewDept({ ...newDept, code: e.target.value.toUpperCase() })
                        }
                        placeholder="DERM"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm font-mono uppercase"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Floor / Wing
                      </label>
                      <input
                        type="text"
                        value={newDept.floor}
                        onChange={(e) => setNewDept({ ...newDept, floor: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Default Consult (min)
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={60}
                        value={newDept.defaultConsultMinutes}
                        onChange={(e) =>
                          setNewDept({ ...newDept, defaultConsultMinutes: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    Create Department
                  </button>
                </form>

                <div className="mt-6 pt-4 border-t border-slate-100 space-y-2">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Active Departments ({departments.length})
                  </p>
                  {departments.map((dept) => (
                    <div
                      key={dept._id}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-100"
                    >
                      <span>
                        <strong className="font-mono text-teal-700">{dept.code}</strong> · {dept.name}
                      </span>
                      <span className="text-slate-500">{dept.floor}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Onboard Doctor */}
              <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm">
                <h3 className="font-bold text-slate-900 flex items-center gap-2">
                  <UserPlus className="w-4 h-4 text-teal-600" />
                  Onboard Doctor
                </h3>
                <form onSubmit={handleCreateDoctor} className="mt-4 space-y-3">
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Full Name
                      </label>
                      <input
                        type="text"
                        required
                        value={newDoc.fullName}
                        onChange={(e) => setNewDoc({ ...newDoc, fullName: e.target.value })}
                        placeholder="Dr. Kavita Rao"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Department
                      </label>
                      <select
                        required
                        value={newDoc.departmentId}
                        onChange={(e) => setNewDoc({ ...newDoc, departmentId: e.target.value })}
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                      >
                        <option value="">Select dept</option>
                        {departments.map((d) => (
                          <option key={d._id} value={d._id}>
                            {d.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Email
                      </label>
                      <input
                        type="email"
                        required
                        value={newDoc.email}
                        onChange={(e) => setNewDoc({ ...newDoc, email: e.target.value })}
                        placeholder="dr.rao@queueless.hospital"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Phone
                      </label>
                      <input
                        type="tel"
                        required
                        value={newDoc.phone}
                        onChange={(e) => setNewDoc({ ...newDoc, phone: e.target.value })}
                        placeholder="+1-555-0299"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-3 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Specialization
                      </label>
                      <input
                        type="text"
                        required
                        value={newDoc.specialization}
                        onChange={(e) => setNewDoc({ ...newDoc, specialization: e.target.value })}
                        placeholder="Clinical Derm"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Room
                      </label>
                      <input
                        type="text"
                        required
                        value={newDoc.roomNumber}
                        onChange={(e) => setNewDoc({ ...newDoc, roomNumber: e.target.value })}
                        placeholder="DM-301"
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Avg Min
                      </label>
                      <input
                        type="number"
                        min={3}
                        max={60}
                        value={newDoc.avgConsultMinutes}
                        onChange={(e) =>
                          setNewDoc({ ...newDoc, avgConsultMinutes: Number(e.target.value) })
                        }
                        className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-xs font-semibold"
                  >
                    Add Doctor to Roster
                  </button>
                </form>

                <div className="mt-6 pt-4 border-t border-slate-100 space-y-2 max-h-64 overflow-y-auto">
                  <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                    Roster Controls
                  </p>
                  {doctors.map((d) => (
                    <div
                      key={d.doctorId}
                      className="flex items-center justify-between text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-100 gap-2"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">{d.doctorName}</p>
                        <p className="text-slate-500">
                          {d.departmentName} · Room {d.roomNumber}
                        </p>
                      </div>
                      <select
                        value={d.status}
                        onChange={(e) =>
                          handleDoctorQuickUpdate(d.doctorId, { status: e.target.value })
                        }
                        className="px-2 py-1 rounded-lg border border-slate-200 bg-white text-xs"
                      >
                        {['Available', 'In Consultation', 'On Break', 'Busy', 'Emergency', 'Offline'].map(
                          (st) => (
                            <option key={st} value={st}>
                              {st}
                            </option>
                          )
                        )}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: AUDIT LOGS */}
          {activeTab === 'logs' && (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100">
                <h3 className="font-bold text-slate-900">Optimization &amp; Emergency Audit Log</h3>
              </div>
              {logs.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No optimization or override actions recorded yet today.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {logs.map((log) => (
                    <div key={log._id} className="p-4 flex items-center justify-between gap-4">
                      <div>
                        <span className="text-[11px] font-mono font-bold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                          {log.actionType}
                        </span>
                        <p className="text-sm font-medium text-slate-900 mt-1">{log.summary}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Performed by {log.performedBy?.fullName} ({log.performedBy?.role}) ·{' '}
                          {new Date(log.createdAt).toLocaleTimeString()}
                        </p>
                      </div>
                      {log.estimatedMinutesSaved > 0 && (
                        <span className="text-xs font-bold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                          ~{log.estimatedMinutesSaved}m saved
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}

      {/* Manual Reassignment Modal */}
      {reassignSource && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 shadow-xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-lg text-slate-900">
                Reassign from {reassignSource.doctorName}
              </h3>
              <button
                onClick={() => setReassignSource(null)}
                className="text-sm text-slate-400 hover:text-slate-700"
              >
                Close
              </button>
            </div>

            <form onSubmit={handleManualReassign} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Select Waiting Patients to Move
                </label>
                <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-xl p-2">
                  {reassignSource.waitingPatients.map((p) => {
                    const checked = selectedAppts.includes(p._id);
                    return (
                      <label
                        key={p._id}
                        className="flex items-center justify-between p-2 rounded-lg hover:bg-slate-50 cursor-pointer text-xs"
                      >
                        <div className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedAppts((prev) => [...prev, p._id]);
                              } else {
                                setSelectedAppts((prev) => prev.filter((id) => id !== p._id));
                              }
                            }}
                          />
                          <span className="font-mono font-bold">{p.tokenNumber}</span>
                          <span>{p.patientName}</span>
                        </div>
                        <span className="text-slate-500">~{p.estimatedWaitMinutes}m wait</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Target Doctor
                </label>
                <select
                  required
                  value={targetDoctorId}
                  onChange={(e) => setTargetDoctorId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Choose target doctor</option>
                  {doctors
                    .filter(
                      (other) =>
                        other.doctorId !== reassignSource.doctorId && other.status !== 'Offline'
                    )
                    .map((other) => (
                      <option key={other.doctorId} value={other.doctorId}>
                        {other.doctorName} ({other.departmentCode}) — {other.waitingCount} waiting ·{' '}
                        {other.status}
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setReassignSource(null)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-sm"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={busy || selectedAppts.length === 0 || !targetDoctorId}
                  className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white text-sm font-semibold"
                >
                  Confirm Reassignment
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </Layout>
  );
}
