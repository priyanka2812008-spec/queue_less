import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Activity, ArrowRight, ShieldCheck, Clock, Users, Sparkles } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { role: 'Patient', label: 'Patient (GM-024)', email: 'patient@queueless.hospital', password: 'Password@123' },
  { role: 'Receptionist', label: 'Receptionist Desk', email: 'reception@queueless.hospital', password: 'Password@123' },
  { role: 'Doctor', label: 'Doctor (Dr. Sharma)', email: 'dr.sharma@queueless.hospital', password: 'Password@123' },
  { role: 'Admin', label: 'Hospital Admin', email: 'admin@queueless.hospital', password: 'Password@123' },
  { role: 'Emergency Staff', label: 'Emergency Triage', email: 'emergency@queueless.hospital', password: 'Password@123' },
];

const ROLE_ROUTES = {
  Patient: '/patient',
  Receptionist: '/receptionist',
  Doctor: '/doctor',
  Admin: '/admin',
  'Emergency Staff': '/emergency',
};

export default function LoginPage() {
  const { login } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const data = await login(email, password);
      navigate(ROLE_ROUTES[data.user.role] || '/');
    } catch (err) {
      setError(err.response?.data?.message || 'Unable to sign in. Check your credentials.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDemoLogin = async (acct) => {
    setError('');
    setEmail(acct.email);
    setPassword(acct.password);
    setSubmitting(true);
    try {
      const data = await login(acct.email, acct.password);
      navigate(ROLE_ROUTES[data.user.role] || '/');
    } catch (err) {
      setError(err.response?.data?.message || 'Demo sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen grid lg:grid-cols-2 bg-slate-50">
      {/* Left Brand Column */}
      <div className="hidden lg:flex flex-col justify-between bg-slate-900 text-white p-12 relative overflow-hidden">
        <div className="absolute inset-0 bg-gradient-to-br from-teal-900/40 via-slate-900 to-slate-950 pointer-events-none" />
        <div className="relative z-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-teal-500 flex items-center justify-center text-white shadow-lg">
              <Activity className="w-6 h-6" />
            </div>
            <div>
              <span className="text-xl font-bold tracking-tight">QueueLess</span>
              <p className="text-xs text-teal-300 font-medium">Hospital Queue &amp; Appointment Optimizer</p>
            </div>
          </div>

          <div className="mt-16 max-w-lg">
            <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-teal-500/15 border border-teal-400/30 text-teal-300 text-xs font-semibold">
              <Sparkles className="w-3.5 h-3.5" />
              Monitor → Predict → Optimize → Notify
            </span>
            <h1 className="mt-5 text-4xl font-extrabold tracking-tight leading-tight">
              “Stop making patients wait blindly.”
            </h1>
            <p className="mt-4 text-slate-300 text-base leading-relaxed">
              Real-time OPD queue orchestration, dynamic consultation duration calibration, and automated doctor workload balancing built for modern hospitals.
            </p>
          </div>
        </div>

        <div className="relative z-10 grid grid-cols-3 gap-4 pt-8 border-t border-slate-800">
          <div>
            <Clock className="w-5 h-5 text-teal-400 mb-2" />
            <p className="text-sm font-semibold">Live Wait ETA</p>
            <p className="text-xs text-slate-400 mt-0.5">Self-calibrating consultation timers</p>
          </div>
          <div>
            <Users className="w-5 h-5 text-teal-400 mb-2" />
            <p className="text-sm font-semibold">Load Balancing</p>
            <p className="text-xs text-slate-400 mt-0.5">Reassign overloaded OPD queues</p>
          </div>
          <div>
            <ShieldCheck className="w-5 h-5 text-teal-400 mb-2" />
            <p className="text-sm font-semibold">5 Role Portals</p>
            <p className="text-xs text-slate-400 mt-0.5">Patient, Desk, Doctor, Admin, ER</p>
          </div>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="flex items-center justify-center p-6 sm:p-12">
        <div className="w-full max-w-md space-y-6">
          <div className="lg:hidden flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-teal-600 flex items-center justify-center text-white">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 className="font-bold text-lg text-slate-900">QueueLess</h2>
              <p className="text-xs text-slate-500">Stop making patients wait blindly.</p>
            </div>
          </div>

          <div>
            <h2 className="text-2xl font-bold text-slate-900 tracking-tight">Sign in to QueueLess</h2>
            <p className="text-sm text-slate-500 mt-1">
              Access your patient portal or hospital operations console.
            </p>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm font-medium">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-sm">
            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Email Address
              </label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@hospital.com"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 uppercase tracking-wider mb-1.5">
                Password
              </label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-teal-500 focus:border-teal-500"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl bg-teal-600 hover:bg-teal-700 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition shadow-sm"
            >
              {submitting ? 'Signing in...' : 'Sign In'}
              <ArrowRight className="w-4 h-4" />
            </button>

            <p className="text-center text-xs text-slate-500 pt-1">
              New patient?{' '}
              <Link to="/register" className="text-teal-600 font-semibold hover:underline">
                Create a patient account
              </Link>
            </p>
          </form>

          {/* Quick Evaluation Access (Real JWT Auth) */}
          <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
                Hospital Demo Portals (1-Click JWT Login)
              </p>
              <span className="text-[11px] font-mono text-slate-400">Password@123</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acct) => (
                <button
                  key={acct.role}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleDemoLogin(acct)}
                  className="text-left px-3 py-2 rounded-xl border border-slate-200 hover:border-teal-400 hover:bg-teal-50/40 transition group"
                >
                  <p className="text-xs font-semibold text-slate-900 group-hover:text-teal-700">
                    {acct.label}
                  </p>
                  <p className="text-[11px] text-slate-400 truncate">{acct.email}</p>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
