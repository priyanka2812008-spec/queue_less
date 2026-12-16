import { useEffect, useState, useCallback } from 'react';
import { Clock, Users, Stethoscope, RefreshCw } from 'lucide-react';
import api from '../api/axios';
import { useSocket } from '../context/SocketContext';
import { DoctorStatusBadge, PriorityBadge, AppointmentStatusBadge } from './StatusBadge';

export default function LiveQueueBoard({ departmentId = '', highlightToken = '' }) {
  const { socket } = useSocket();
  const [queues, setQueues] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [selectedDept, setSelectedDept] = useState(departmentId);
  const [loading, setLoading] = useState(true);

  const fetchLive = useCallback(async () => {
    try {
      const params = selectedDept ? { departmentId: selectedDept } : {};
      const [qRes, dRes] = await Promise.all([
        api.get('/queue/live', { params }),
        api.get('/appointments/departments'),
      ]);
      setQueues(qRes.data.queues || []);
      setDepartments(dRes.data.departments || []);
    } catch {
      // ignore transient error
    } finally {
      setLoading(false);
    }
  }, [selectedDept]);

  useEffect(() => {
    fetchLive();
  }, [fetchLive]);

  useEffect(() => {
    if (!socket) return;
    const onUpdate = () => fetchLive();
    socket.on('queue:updated', onUpdate);
    socket.on('doctor:status_changed', onUpdate);
    return () => {
      socket.off('queue:updated', onUpdate);
      socket.off('doctor:status_changed', onUpdate);
    };
  }, [socket, fetchLive]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-wrap">
          <button
            onClick={() => setSelectedDept('')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              selectedDept === ''
                ? 'bg-slate-900 text-white'
                : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
            }`}
          >
            All Departments
          </button>
          {departments.map((d) => (
            <button
              key={d._id}
              onClick={() => setSelectedDept(d._id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                selectedDept === d._id
                  ? 'bg-teal-600 text-white'
                  : 'bg-white border border-slate-200 text-slate-600 hover:bg-slate-50'
              }`}
            >
              {d.code} · {d.name}
            </button>
          ))}
        </div>
        <button
          onClick={fetchLive}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-white"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          Refresh
        </button>
      </div>

      {loading ? (
        <div className="text-sm text-slate-500 py-8 text-center">Loading live queues...</div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {queues.map((item) => (
            <div
              key={item.doctor._id}
              className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-semibold uppercase tracking-wider text-teal-700">
                      {item.doctor.department?.name} · Room {item.doctor.roomNumber}
                    </span>
                    <h3 className="font-bold text-slate-900 text-base mt-0.5 flex items-center gap-1.5">
                      <Stethoscope className="w-4 h-4 text-slate-400" />
                      {item.doctor.name}
                    </h3>
                  </div>
                  <DoctorStatusBadge status={item.doctor.status} />
                </div>

                {/* Current Token Highlight */}
                <div className="mt-4 p-3 rounded-xl bg-slate-900 text-white flex items-center justify-between">
                  <div>
                    <p className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">
                      Now Serving
                    </p>
                    <p className="text-xl font-bold font-mono tabular-nums tracking-tight mt-0.5">
                      {item.currentToken || '—'}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-widest text-slate-400 font-semibold">
                      Waiting
                    </p>
                    <p className="text-lg font-bold tabular-nums flex items-center justify-end gap-1">
                      <Users className="w-4 h-4 text-teal-400" />
                      {item.totalWaiting}
                    </p>
                  </div>
                </div>

                {/* Next in Line */}
                <div className="mt-3 space-y-1.5">
                  <p className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                    Waiting Queue
                  </p>
                  {item.waitingQueue.length === 0 ? (
                    <p className="text-xs text-slate-400 py-2">No patients currently waiting.</p>
                  ) : (
                    item.waitingQueue.slice(0, 5).map((q) => {
                      const isMine = highlightToken && q.tokenNumber === highlightToken;
                      return (
                        <div
                          key={q._id}
                          className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs border ${
                            isMine
                              ? 'bg-teal-50 border-teal-300 text-teal-900 font-semibold'
                              : 'bg-slate-50 border-slate-100 text-slate-700'
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold tabular-nums">{q.tokenNumber}</span>
                            <PriorityBadge priority={q.priority} />
                            {q.status === 'Checked-In' && (
                              <AppointmentStatusBadge status="Checked-In" />
                            )}
                          </div>
                          <span className="flex items-center gap-1 text-slate-500 tabular-nums">
                            <Clock className="w-3 h-3" />
                            ~{q.estimatedWaitMinutes}m
                          </span>
                        </div>
                      );
                    })
                  )}
                  {item.waitingQueue.length > 5 && (
                    <p className="text-[11px] text-slate-400 text-center pt-1">
                      +{item.waitingQueue.length - 5} more in queue
                    </p>
                  )}
                </div>
              </div>

              <div className="mt-3 pt-3 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
                <span>Avg consult: {item.doctor.avgConsultMinutes} min</span>
                <span>Scheduled later: {item.scheduledCount}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
