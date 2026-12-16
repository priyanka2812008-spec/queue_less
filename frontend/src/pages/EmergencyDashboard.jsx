import { useState, useEffect, useCallback } from 'react';
import { ShieldAlert, Siren, CheckCircle2, Clock, Stethoscope } from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import Layout from '../components/Layout';
import {
  AppointmentStatusBadge,
  DoctorStatusBadge,
  PriorityBadge,
} from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';

export default function EmergencyDashboard() {
  const { socket } = useSocket();
  const [loading, setLoading] = useState(true);
  const [cases, setCases] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  const [form, setForm] = useState({
    fullName: '',
    phone: '',
    age: '',
    gender: 'Male',
    departmentId: '',
    doctorId: '',
    triageLevel: 'Critical',
    emergencyNotes: '',
    immediateOverride: true,
  });

  const fetchOverview = useCallback(async () => {
    try {
      const [ovRes, deptRes] = await Promise.all([
        api.get('/emergency/overview'),
        api.get('/appointments/departments'),
      ]);
      setCases(ovRes.data.emergencyCases || []);
      setDoctors(ovRes.data.doctors || []);
      setDepartments(deptRes.data.departments || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load emergency triage overview.',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchOverview();
  }, [fetchOverview]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => fetchOverview();
    socket.on('emergency:alert', onUpdate);
    socket.on('queue:updated', onUpdate);
    socket.on('doctor:status_changed', onUpdate);
    return () => {
      socket.off('emergency:alert', onUpdate);
      socket.off('queue:updated', onUpdate);
      socket.off('doctor:status_changed', onUpdate);
    };
  }, [socket, fetchOverview]);

  const handleTriageSubmit = async (e) => {
    e.preventDefault();
    setBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.post('/emergency/triage', {
        ...form,
        age: form.age ? Number(form.age) : undefined,
      });
      setFeedback({ type: 'success', text: data.message });
      setForm({
        fullName: '',
        phone: '',
        age: '',
        gender: 'Male',
        departmentId: '',
        doctorId: '',
        triageLevel: 'Critical',
        emergencyNotes: '',
        immediateOverride: true,
      });
      await fetchOverview();
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Emergency dispatch failed.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleResolve = async (id) => {
    setBusy(true);
    try {
      const { data } = await api.patch(`/emergency/${id}/resolve`);
      setFeedback({ type: 'success', text: data.message });
      await fetchOverview();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Failed to resolve case.' });
    } finally {
      setBusy(false);
    }
  };

  const deptDoctors = (form.departmentId
    ? doctors.filter((d) => String(d.departmentId) === String(form.departmentId))
    : doctors
  )
    .filter((d) => d.status !== 'Offline')
    .sort((a, b) => a.waitingCount - b.waitingCount);

  return (
    <Layout
      title="Emergency Triage & Priority Override"
      subtitle="Dispatch critical cases to the front of OPD queues and automatically recalibrate waiting ETAs."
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
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Triage Dispatch Form */}
          <div className="lg:col-span-5 bg-white rounded-2xl border border-rose-200 p-6 shadow-sm">
            <div className="flex items-center gap-2 text-rose-600 font-bold text-sm uppercase tracking-wider">
              <Siren className="w-5 h-5" />
              Dispatch Priority Override
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Inserts patient at position #1, notifies the assigned doctor, and updates waiting patients&apos; ETAs via Socket.IO.
            </p>

            <form onSubmit={handleTriageSubmit} className="mt-5 space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Patient Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="e.g. Rajesh Verma"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Phone / Contact *
                  </label>
                  <input
                    type="tel"
                    required
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    placeholder="+1-555-0911"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                  <input
                    type="number"
                    min={0}
                    max={130}
                    value={form.age}
                    onChange={(e) => setForm({ ...form, age: e.target.value })}
                    placeholder="52"
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                  <select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Triage Level
                  </label>
                  <select
                    value={form.triageLevel}
                    onChange={(e) => setForm({ ...form, triageLevel: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-rose-200 bg-rose-50 text-rose-800 font-semibold text-sm"
                  >
                    <option value="Critical">Critical</option>
                    <option value="High">High</option>
                    <option value="Moderate">Moderate</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Department *
                  </label>
                  <select
                    required
                    value={form.departmentId}
                    onChange={(e) =>
                      setForm({ ...form, departmentId: e.target.value, doctorId: '' })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d._id} value={d._id}>
                        {d.code} · {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Target Doctor *
                  </label>
                  <select
                    required
                    value={form.doctorId}
                    onChange={(e) => setForm({ ...form, doctorId: e.target.value })}
                    className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
                  >
                    <option value="">Select doctor</option>
                    {deptDoctors.map((doc) => (
                      <option key={doc.doctorId} value={doc.doctorId}>
                        {doc.doctorName} ({doc.status} · {doc.waitingCount} waiting)
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Clinical Triage Notes *
                </label>
                <textarea
                  required
                  rows={2}
                  value={form.emergencyNotes}
                  onChange={(e) => setForm({ ...form, emergencyNotes: e.target.value })}
                  placeholder="e.g. Acute chest pain, BP 170/105, immediate ECG required"
                  className="w-full px-3 py-2 rounded-xl border border-slate-200 text-sm"
                />
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700 bg-rose-50/60 p-3 rounded-xl border border-rose-100 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.immediateOverride}
                  onChange={(e) => setForm({ ...form, immediateOverride: e.target.checked })}
                />
                <span>
                  <strong>Immediate Doctor Override</strong> — flag doctor status as Emergency &amp; notify queued patients
                </span>
              </label>

              <button
                type="submit"
                disabled={busy}
                className="w-full py-2.5 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white font-bold text-sm inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <ShieldAlert className="w-4 h-4" />
                {busy ? 'Dispatching...' : 'Dispatch Priority Token'}
              </button>
            </form>
          </div>

          {/* Right Column: Active Emergency Cases & Doctor Readiness */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
                <h2 className="font-bold text-slate-900">
                  Active Emergency &amp; Urgent Cases ({cases.length})
                </h2>
              </div>
              {cases.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No emergency or urgent cases logged today.
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {cases.map((c) => (
                    <div
                      key={c._id}
                      className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono font-bold text-sm px-2.5 py-0.5 rounded bg-rose-900 text-white">
                            {c.tokenNumber}
                          </span>
                          <PriorityBadge priority={c.priority} />
                          <AppointmentStatusBadge status={c.status} />
                          {c.triageLevel !== 'None' && (
                            <span className="text-[11px] font-bold text-rose-700">
                              Triage: {c.triageLevel}
                            </span>
                          )}
                        </div>
                        <p className="text-sm font-semibold text-slate-900">
                          {c.patientId?.fullName} → {c.doctorId?.userId?.fullName} (Room{' '}
                          {c.doctorId?.roomNumber})
                        </p>
                        <p className="text-xs text-slate-600">{c.emergencyNotes || c.reasonForVisit}</p>
                      </div>

                      {!['Completed', 'Cancelled'].includes(c.status) && (
                        <button
                          onClick={() => handleResolve(c._id)}
                          disabled={busy}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1 shrink-0"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Mark Resolved
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Doctor Readiness Grid */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
              <h3 className="font-bold text-slate-900 text-sm mb-3 flex items-center gap-2">
                <Stethoscope className="w-4 h-4 text-teal-600" />
                Live Doctor Readiness
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {doctors.map((d) => (
                  <div
                    key={d.doctorId}
                    className="p-3 rounded-xl border border-slate-200 bg-slate-50/70 flex items-center justify-between"
                  >
                    <div>
                      <p className="font-semibold text-xs text-slate-900">{d.doctorName}</p>
                      <p className="text-[11px] text-slate-500">
                        {d.departmentCode} · Room {d.roomNumber} · {d.waitingCount} waiting
                      </p>
                    </div>
                    <div className="text-right space-y-1">
                      <DoctorStatusBadge status={d.status} />
                      <p className="text-[11px] text-slate-400 flex items-center justify-end gap-1">
                        <Clock className="w-3 h-3" />
                        {d.totalQueueWaitMinutes}m backlog
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </Layout>
  );
}
