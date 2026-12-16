export function AppointmentStatusBadge({ status }) {
  const styles = {
    Scheduled: 'bg-sky-50 text-sky-700 border-sky-200',
    'Checked-In': 'bg-indigo-50 text-indigo-700 border-indigo-200',
    Waiting: 'bg-amber-50 text-amber-800 border-amber-200',
    'In Consultation': 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Completed: 'bg-slate-100 text-slate-700 border-slate-200',
    Cancelled: 'bg-rose-50 text-rose-700 border-rose-200',
    Rescheduled: 'bg-purple-50 text-purple-700 border-purple-200',
    'No-Show': 'bg-orange-50 text-orange-700 border-orange-200',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      {status === 'In Consultation' && (
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
      )}
      {status}
    </span>
  );
}

export function DoctorStatusBadge({ status }) {
  const styles = {
    Available: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    'In Consultation': 'bg-teal-50 text-teal-800 border-teal-200',
    'On Break': 'bg-amber-50 text-amber-800 border-amber-200',
    Busy: 'bg-orange-50 text-orange-700 border-orange-200',
    Emergency: 'bg-rose-50 text-rose-700 border-rose-200',
    Offline: 'bg-slate-100 text-slate-500 border-slate-200',
  };

  const dotColors = {
    Available: 'bg-emerald-500',
    'In Consultation': 'bg-teal-500 animate-pulse',
    'On Break': 'bg-amber-500',
    Busy: 'bg-orange-500',
    Emergency: 'bg-rose-500 animate-ping',
    Offline: 'bg-slate-400',
  };

  return (
    <span
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border ${
        styles[status] || 'bg-slate-100 text-slate-700 border-slate-200'
      }`}
    >
      <span className={`w-1.5 h-1.5 rounded-full ${dotColors[status] || 'bg-slate-400'}`} />
      {status}
    </span>
  );
}

export function PriorityBadge({ priority }) {
  if (!priority || priority === 'Normal') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium bg-slate-100 text-slate-600">
        Normal
      </span>
    );
  }
  const cls =
    priority === 'Emergency'
      ? 'bg-rose-600 text-white shadow-sm'
      : 'bg-amber-500 text-white';
  return (
    <span className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-bold uppercase tracking-wide ${cls}`}>
      {priority}
    </span>
  );
}

export function LoadLevelBadge({ level }) {
  const map = {
    Optimal: 'bg-emerald-50 text-emerald-700 border-emerald-200',
    Moderate: 'bg-amber-50 text-amber-800 border-amber-200',
    Overloaded: 'bg-rose-50 text-rose-700 border-rose-200',
    Offline: 'bg-slate-100 text-slate-500 border-slate-200',
  };
  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border ${map[level] || map.Optimal}`}>
      {level}
    </span>
  );
}
