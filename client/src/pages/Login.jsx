import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { Truck, BellRing, ClipboardCheck, History } from 'lucide-react';
import { useAuth } from '../AuthContext';

const FEATURES = [
  { icon: BellRing, text: 'Overdue services flagged the moment they slip' },
  { icon: ClipboardCheck, text: 'Every job tracked from due to completed' },
  { icon: History, text: 'A permanent history that nobody can rewrite' },
];

export default function Login() {
  const { user, login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Already logged in: go to the app
  if (user) return <Navigate to="/" replace />;

  async function handleSubmit(e) {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await login(email, password);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Demo accounts, so a reviewer can try both roles in one click
  function fill(demoEmail) {
    setEmail(demoEmail);
    setPassword('Fleet@2026');
  }

  return (
    <div className="min-h-screen md:grid md:grid-cols-2">
      <div
        className="hidden flex-col justify-between p-12 text-white md:flex"
        style={{ background: 'linear-gradient(135deg, #0f172a 0%, #115e59 100%)' }}
      >
        <div className="flex items-center gap-2.5">
          <span className="rounded-xl bg-teal-500 p-2"><Truck size={22} /></span>
          <span className="text-xl font-bold tracking-tight">FleetPulse</span>
        </div>
        <div>
          <h1 className="text-4xl font-bold leading-tight">
            Every vehicle.<br />Every service.<br />Never overdue.
          </h1>
          <ul className="mt-8 space-y-4">
            {FEATURES.map((f) => (
              <li key={f.text} className="flex items-center gap-3 text-teal-50/90">
                <span className="rounded-lg bg-white/10 p-2"><f.icon size={18} /></span>
                {f.text}
              </li>
            ))}
          </ul>
        </div>
        <p className="text-sm text-teal-100/60">Fleet maintenance, without the whiteboard.</p>
      </div>

      <div className="flex min-h-screen items-center justify-center p-6 md:min-h-0">
        <div className="w-full max-w-sm">
          <h2 className="text-2xl font-bold text-slate-900">Welcome back</h2>
          <p className="mt-1 text-slate-500">Sign in to manage your fleet.</p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            <div>
              <label htmlFor="email" className="mb-1 block text-sm font-medium text-slate-700">Email</label>
              <input
                id="email" type="email" required value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            <div>
              <label htmlFor="password" className="mb-1 block text-sm font-medium text-slate-700">Password</label>
              <input
                id="password" type="password" required value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
              />
            </div>
            {error && <p className="rounded-xl bg-red-50 px-4 py-2.5 text-sm text-red-700">{error}</p>}
            <button
              type="submit" disabled={busy}
              className="w-full rounded-xl bg-teal-600 py-2.5 font-semibold text-white transition hover:bg-teal-700 disabled:opacity-60"
            >
              {busy ? 'Signing in…' : 'Sign in'}
            </button>
          </form>

          <div className="mt-8 rounded-2xl bg-slate-100 p-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Demo accounts</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => fill('manager@fleet.demo')}
                className="flex-1 rounded-xl bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:ring-teal-400">
                Fleet manager
              </button>
              <button type="button" onClick={() => fill('tech1@fleet.demo')}
                className="flex-1 rounded-xl bg-white px-3 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 hover:ring-teal-400">
                Technician
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}