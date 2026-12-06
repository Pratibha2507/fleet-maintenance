import { useEffect, useState } from 'react';
import { NavLink, Outlet } from 'react-router-dom';
import { LayoutDashboard, Truck, Wrench, Bell, Gauge, LogOut } from 'lucide-react';
import { useAuth } from '../AuthContext';
import { api } from '../api';

const MANAGER_NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/vehicles', label: 'Vehicles', icon: Truck },
  { to: '/records', label: 'Service records', icon: Wrench },
  { to: '/alerts', label: 'Alerts', icon: Bell, badge: true },
  { to: '/odometer', label: 'Odometer and CSV', icon: Gauge },
];
const TECHNICIAN_NAV = [{ to: '/records', label: 'My work', icon: Wrench }];

export default function Layout() {
  const { user, logout } = useAuth();
  const isManager = user.role === 'manager';
  const nav = isManager ? MANAGER_NAV : TECHNICIAN_NAV;
  const [alertCount, setAlertCount] = useState(0);

  // The badge shows how many overdue alerts are waiting.
  // It refreshes every minute, and straight away when an alert is dismissed.
  useEffect(() => {
    if (!isManager) return undefined;
    let stopped = false;
    const load = () =>
      api('/api/alerts')
        .then((d) => { if (!stopped) setAlertCount(d.count); })
        .catch(() => {});
    load();
    const timer = setInterval(load, 60000);
    window.addEventListener('alerts-changed', load);
    return () => {
      stopped = true;
      clearInterval(timer);
      window.removeEventListener('alerts-changed', load);
    };
  }, [isManager]);

  const linkClass = ({ isActive }) =>
    `flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition ${
      isActive ? 'bg-teal-500/15 text-teal-300' : 'text-slate-400 hover:bg-white/5 hover:text-white'
    }`;

  const links = nav.map((item) => (
    <NavLink key={item.to} to={item.to} end={item.end} className={linkClass}>
      <item.icon size={18} />
      <span>{item.label}</span>
      {item.badge && alertCount > 0 && (
        <span className="ml-auto rounded-full bg-red-500 px-2 py-0.5 text-xs font-semibold text-white">
          {alertCount}
        </span>
      )}
    </NavLink>
  ));

  const brand = (
    <div className="flex items-center gap-2.5">
      <span className="rounded-xl bg-teal-500 p-2 text-white"><Truck size={20} /></span>
      <span className="text-lg font-bold tracking-tight text-white">FleetPulse</span>
    </div>
  );

  return (
    <div className="min-h-screen md:flex">
      {/* Sidebar on larger screens */}
      <aside className="hidden bg-slate-900 md:sticky md:top-0 md:flex md:h-screen md:w-64 md:shrink-0 md:flex-col">
        <div className="p-5">{brand}</div>
        <nav className="flex-1 space-y-1 px-3">{links}</nav>
        <div className="m-3 rounded-2xl bg-white/5 p-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center rounded-full bg-teal-500 font-semibold text-white">
              {user.name.charAt(0)}
            </span>
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium text-white">{user.name}</p>
              <p className="text-xs capitalize text-slate-400">{user.role}</p>
            </div>
            <button onClick={logout} title="Log out" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white">
              <LogOut size={18} />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        {/* Top bar on phones */}
        <header className="bg-slate-900 md:hidden">
          <div className="flex items-center justify-between px-4 py-3">
            {brand}
            <button onClick={logout} title="Log out" className="rounded-lg p-2 text-slate-300 hover:bg-white/10">
              <LogOut size={18} />
            </button>
          </div>
          <nav className="flex gap-1 overflow-x-auto px-2 pb-2">{links}</nav>
        </header>

        <main className="mx-auto max-w-7xl p-4 md:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}