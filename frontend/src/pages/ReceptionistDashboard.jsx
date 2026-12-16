import { useState, useEffect, useCallback } from 'react';
import {
  UserPlus,
  Search,
  CheckCircle,
  ClipboardCheck,
  LayoutGrid,
  Ticket,
  Clock,
  XCircle,
} from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import Layout from '../components/Layout';
import LiveQueueBoard from '../components/LiveQueueBoard';
import { AppointmentStatusBadge, PriorityBadge } from '../components/StatusBadge';
import { LoadingSpinner } from '../components/LoadingSpinner';

export default function ReceptionistDashboard() {
  const { socket } = useSocket();
  const [activeTab, setActiveTab] = useState('desk');
  const [loading, setLoading] = useState(true);
  const [appointments, setAppointments] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [doctors, setDoctors] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [dateFilter, setDateFilter] = useState(() => new Date().toISOString().split('T')[0]);
  const [feedback, setFeedback] = useState({ type: '', text: '' });

  // Patient search tab state
  const [patientQuery, setPatientQuery] = useState('');
  const [patientResults, setPatientResults] = useState([]);

  // Walk-in registration state
  const [walkIn, setWalkIn] = useState({
    patientId: '',
    fullName: '',
    email: '',
    phone: '',
    age: '',
    gender: 'Male',
    departmentId: '',
    doctorId: '',
    priority: 'Normal',
    reasonForVisit: '',
  });
  const [walkInBusy, setWalkInBusy] = useState(false);

  const fetchDeskData = useCallback(async () => {
    try {
      const [apptRes, deptRes, docRes] = await Promise.all([
        api.get('/receptionist/appointments', {
          params: { date: dateFilter, status: statusFilter, search: searchQuery },
        }),
        api.get('/appointments/departments'),
        api.get('/appointments/doctors'),
      ]);
      setAppointments(apptRes.data.appointments || []);
      setDepartments(deptRes.data.departments || []);
      setDoctors(docRes.data.doctors || []);
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Failed to load reception desk data.',
      });
    } finally {
      setLoading(false);
    }
  }, [dateFilter, statusFilter, searchQuery]);

  useEffect(() => {
    fetchDeskData();
  }, [fetchDeskData]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => fetchDeskData();
    socket.on('queue:updated', onUpdate);
    socket.on('doctor:status_changed', onUpdate);
    return () => {
      socket.off('queue:updated', onUpdate);
      socket.off('doctor:status_changed', onUpdate);
    };
  }, [socket, fetchDeskData]);

  const handlePatientSearch = async (q = patientQuery) => {
    try {
      const { data } = await api.get('/receptionist/patients/search', { params: { q } });
      setPatientResults(data.patients || []);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    if (activeTab === 'search') {
      handlePatientSearch();
    }
  }, [activeTab]);

  const handleCheckIn = async (id, toQueue = true) => {
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.patch(`/receptionist/appointments/${id}/check-in`, { toQueue });
      setFeedback({ type: 'success', text: data.message });
      await fetchDeskData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Check-in failed.' });
    }
  };

  const handleStatusUpdate = async (id, status) => {
    setFeedback({ type: '', text: '' });
    try {
      const { data } = await api.patch(`/receptionist/appointments/${id}/status`, { status });
      setFeedback({ type: 'success', text: data.message });
      await fetchDeskData();
    } catch (err) {
      setFeedback({ type: 'error', text: err.response?.data?.message || 'Status update failed.' });
    }
  };

  const handleWalkInSubmit = async (e) => {
    e.preventDefault();
    setWalkInBusy(true);
    setFeedback({ type: '', text: '' });
    try {
      const payload = {
        ...walkIn,
        age: walkIn.age ? Number(walkIn.age) : undefined,
        email: walkIn.email || undefined,
        patientId: walkIn.patientId || undefined,
      };
      const { data } = await api.post('/receptionist/walk-in', payload);
      setFeedback({
        type: 'success',
        text: `Walk-in registered! Issued Token: ${data.appointment.tokenNumber} (Est. wait: ${data.appointment.estimatedWaitMinutes} min).`,
      });
      setWalkIn({
        patientId: '',
        fullName: '',
        email: '',
        phone: '',
        age: '',
        gender: 'Male',
        departmentId: '',
        doctorId: '',
        priority: 'Normal',
        reasonForVisit: '',
      });
      await fetchDeskData();
      setActiveTab('desk');
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Walk-in registration failed.',
      });
    } finally {
      setWalkInBusy(false);
    }
  };

  const startWalkInForPatient = (p) => {
    setWalkIn((prev) => ({
      ...prev,
      patientId: p._id,
      fullName: p.fullName,
      email: p.email?.endsWith('.local') ? '' : p.email,
      phone: p.phone,
      age: p.age ?? '',
      gender: p.gender || 'Male',
    }));
    setActiveTab('walkin');
  };

  const walkInDoctors = walkIn.departmentId
    ? doctors.filter(
        (d) => String(d.departmentId?._id || d.departmentId) === String(walkIn.departmentId)
      )
    : doctors;

  const navItems = [
    { id: 'desk', label: 'Verify & Check-In', icon: ClipboardCheck },
    { id: 'walkin', label: 'Walk-In Registration', icon: UserPlus },
    { id: 'search', label: 'Patient Directory', icon: Search },
    { id: 'board', label: 'Live OPD Queues', icon: LayoutGrid },
  ];

  return (
    <Layout
      title="Receptionist Operations Desk"
      subtitle="Verify scheduled appointments, register walk-in patients, issue tokens, and manage check-ins."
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

      {/* TAB 1: VERIFY & CHECK-IN DESK */}
      {activeTab === 'desk' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5 flex-1">
              <div className="relative flex-1 min-w-[220px] max-w-sm">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search token, patient name, phone..."
                  className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm focus:ring-2 focus:ring-teal-500 focus:outline-none"
                />
              </div>
              <input
                type="date"
                value={dateFilter}
                onChange={(e) => setDateFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="px-3 py-2 rounded-xl border border-slate-200 text-sm bg-white"
              >
                <option value="All">All Statuses</option>
                <option value="Scheduled">Scheduled (Unverified)</option>
                <option value="Checked-In">Checked-In</option>
                <option value="Waiting">Waiting</option>
                <option value="In Consultation">In Consultation</option>
                <option value="Completed">Completed</option>
                <option value="No-Show">No-Show</option>
                <option value="Cancelled">Cancelled</option>
              </select>
            </div>

            <button
              onClick={() => setActiveTab('walkin')}
              className="px-4 py-2 rounded-xl bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold inline-flex items-center gap-1.5"
            >
              <UserPlus className="w-4 h-4" />
              New Walk-In
            </button>
          </div>

          {loading ? (
            <LoadingSpinner />
          ) : (
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/70 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Token</th>
                    <th className="py-3 px-4">Patient</th>
                    <th className="py-3 px-4">Department / Doctor</th>
                    <th className="py-3 px-4">Slot</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">ETA</th>
                    <th className="py-3 px-4 text-right">Desk Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {appointments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-10 text-center text-slate-500">
                        No appointments match your filter.
                      </td>
                    </tr>
                  ) : (
                    appointments.map((a) => (
                      <tr key={a._id} className="hover:bg-slate-50/70">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-slate-900">
                              {a.tokenNumber}
                            </span>
                            <PriorityBadge priority={a.priority} />
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-semibold text-slate-900">{a.patientId?.fullName}</p>
                          <p className="text-xs text-slate-500">
                            {a.patientId?.phone} · {a.patientId?.age ?? '—'}y {a.patientId?.gender}
                          </p>
                        </td>
                        <td className="py-3.5 px-4">
                          <p className="font-medium text-slate-800">
                            {a.doctorId?.userId?.fullName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {a.departmentId?.name} · Room {a.doctorId?.roomNumber}
                          </p>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-xs text-slate-600">
                          {a.slotTime}
                        </td>
                        <td className="py-3.5 px-4">
                          <AppointmentStatusBadge status={a.status} />
                        </td>
                        <td className="py-3.5 px-4 text-xs text-slate-600 tabular-nums">
                          {['Waiting', 'Checked-In', 'Scheduled'].includes(a.status) ? (
                            <span className="inline-flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5 text-slate-400" />
                              ~{a.estimatedWaitMinutes}m
                            </span>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="py-3.5 px-4 text-right space-x-1.5 whitespace-nowrap">
                          {a.status === 'Scheduled' && (
                            <>
                              <button
                                onClick={() => handleCheckIn(a._id, false)}
                                className="px-2.5 py-1 rounded-lg border border-indigo-200 bg-indigo-50 text-indigo-700 text-xs font-semibold hover:bg-indigo-100"
                              >
                                Verify
                              </button>
                              <button
                                onClick={() => handleCheckIn(a._id, true)}
                                className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700 inline-flex items-center gap-1"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                                Check In &amp; Queue
                              </button>
                            </>
                          )}
                          {a.status === 'Checked-In' && (
                            <button
                              onClick={() => handleStatusUpdate(a._id, 'Waiting')}
                              className="px-2.5 py-1 rounded-lg bg-teal-600 text-white text-xs font-semibold hover:bg-teal-700"
                            >
                              Send to Queue
                            </button>
                          )}
                          {['Scheduled', 'Checked-In', 'Waiting'].includes(a.status) && (
                            <button
                              onClick={() => handleStatusUpdate(a._id, 'No-Show')}
                              className="px-2.5 py-1 rounded-lg border border-orange-200 text-orange-700 text-xs font-semibold hover:bg-orange-50 inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              No-Show
                            </button>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: WALK-IN REGISTRATION */}
      {activeTab === 'walkin' && (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm max-w-3xl">
          <div className="flex items-center justify-between mb-4">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Register Walk-In Patient</h2>
              <p className="text-xs text-slate-500">
                Issues an instant department token and adds the patient directly into today&apos;s live waiting queue.
              </p>
            </div>
            {walkIn.patientId && (
              <button
                type="button"
                onClick={() =>
                  setWalkIn((w) => ({
                    ...w,
                    patientId: '',
                    fullName: '',
                    email: '',
                    phone: '',
                    age: '',
                  }))
                }
                className="text-xs text-rose-600 font-semibold underline"
              >
                Clear Linked Patient
              </button>
            )}
          </div>

          <form onSubmit={handleWalkInSubmit} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Patient Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={walkIn.fullName}
                  onChange={(e) => setWalkIn({ ...walkIn, fullName: e.target.value })}
                  placeholder="e.g. Suresh Raina"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Phone Number *
                </label>
                <input
                  type="tel"
                  required
                  value={walkIn.phone}
                  onChange={(e) => setWalkIn({ ...walkIn, phone: e.target.value })}
                  placeholder="+1-555-0190"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Email (Optional)
                </label>
                <input
                  type="email"
                  value={walkIn.email}
                  onChange={(e) => setWalkIn({ ...walkIn, email: e.target.value })}
                  placeholder="patient@email.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Age</label>
                <input
                  type="number"
                  min={0}
                  max={130}
                  value={walkIn.age}
                  onChange={(e) => setWalkIn({ ...walkIn, age: e.target.value })}
                  placeholder="35"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Gender</label>
                <select
                  value={walkIn.gender}
                  onChange={(e) => setWalkIn({ ...walkIn, gender: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                  <option value="Prefer not to say">Prefer not to say</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Department *
                </label>
                <select
                  required
                  value={walkIn.departmentId}
                  onChange={(e) =>
                    setWalkIn({ ...walkIn, departmentId: e.target.value, doctorId: '' })
                  }
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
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
                  Assign Doctor *
                </label>
                <select
                  required
                  value={walkIn.doctorId}
                  onChange={(e) => setWalkIn({ ...walkIn, doctorId: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="">Select doctor</option>
                  {walkInDoctors.map((doc) => (
                    <option key={doc._id} value={doc._id}>
                      {doc.userId?.fullName} ({doc.activeQueueCount || 0} waiting · {doc.status})
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Priority</label>
                <select
                  value={walkIn.priority}
                  onChange={(e) => setWalkIn({ ...walkIn, priority: e.target.value })}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm bg-white"
                >
                  <option value="Normal">Normal</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Reason / Chief Complaint
              </label>
              <input
                type="text"
                value={walkIn.reasonForVisit}
                onChange={(e) => setWalkIn({ ...walkIn, reasonForVisit: e.target.value })}
                placeholder="e.g. High fever since 2 days"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm"
              />
            </div>

            <button
              type="submit"
              disabled={walkInBusy}
              className="px-6 py-2.5 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-50 text-white font-semibold text-sm inline-flex items-center gap-2"
            >
              <Ticket className="w-4 h-4" />
              {walkInBusy ? 'Generating Token...' : 'Issue Walk-In Token & Queue'}
            </button>
          </form>
        </div>
      )}

      {/* TAB 3: PATIENT SEARCH */}
      {activeTab === 'search' && (
        <div className="space-y-4">
          <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={patientQuery}
                onChange={(e) => setPatientQuery(e.target.value)}
                onKeyDown={(e) => e.key === 'Enter' && handlePatientSearch(patientQuery)}
                placeholder="Search by patient name, phone, email, or token (e.g. GM-024)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl border border-slate-200 text-sm"
              />
            </div>
            <button
              onClick={() => handlePatientSearch(patientQuery)}
              className="px-4 py-2 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              Search
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 shadow-sm divide-y divide-slate-100">
            {patientResults.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500">No patients found.</div>
            ) : (
              patientResults.map((p) => (
                <div key={p._id} className="p-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="font-semibold text-slate-900 text-sm">
                      {p.fullName}{' '}
                      {p.isWalkIn && (
                        <span className="ml-1.5 text-[10px] px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                          Walk-In
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {p.phone} · {p.email} · {p.age ?? '—'}y {p.gender}
                    </p>
                  </div>
                  <button
                    onClick={() => startWalkInForPatient(p)}
                    className="px-3 py-1.5 rounded-lg border border-teal-200 bg-teal-50 text-teal-700 text-xs font-semibold hover:bg-teal-100"
                  >
                    + Issue Walk-In Token
                  </button>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: LIVE OPD QUEUE BOARD */}
      {activeTab === 'board' && <LiveQueueBoard />}
    </Layout>
  );
}
