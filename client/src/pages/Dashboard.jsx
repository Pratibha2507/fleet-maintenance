import { useEffect, useState } from 'react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ResponsiveContainer } from 'recharts';
import { Truck, Wrench, CheckCircle2, AlertTriangle } from 'lucide-react';
import { api } from '../api';

const STATUS_STYLE = {
  due: { label: 'Due', bar: 'bg-amber-500' },
  booked: { label: 'Booked', bar: 'bg-sky-500' },
  in_service: { label: 'In service', bar: 'bg-violet-500' },
  completed: { label: 'Completed', bar: 'bg-emerald-500' },
};

// "2026-11-30" becomes "30 Nov"
function formatWeek(iso) {
  return new Date(`${iso}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}

function StatCard({ label, value, icon: Icon, tone }) {
  return (
    <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-slate-500">{label}</p>
        <span className={`rounded-xl p-2 ${tone}`}><Icon size={20} /></span>
      </div>
      <p className="mt-3 text-3xl font-bold text-slate-900">{value}</p>
    </div>
  );
}

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api('/api/dashboard').then(setData).catch((e) => setError(e.message));
  }, []);

  if (error) return <p className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading dashboard…</p>;

  const { headline, by_status: byStatus, by_technician: technicians, completed_per_week: weekly } = data;
  const totalRecords = Object.values(byStatus).reduce((a, b) => a + b, 0) || 1;
  const chartData = weekly.map((w) => ({ week: formatWeek(w.week_start), completed: w.completed }));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Fleet overview</h1>
        <p className="text-slate-500">Where every vehicle stands today.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="Vehicles due" value={headline.vehicles_due} icon={Truck} tone="bg-amber-100 text-amber-700" />
        <StatCard label="In service now" value={headline.vehicles_in_service} icon={Wrench} tone="bg-violet-100 text-violet-700" />
        <StatCard label="Completed this week" value={headline.completed_this_week} icon={CheckCircle2} tone="bg-emerald-100 text-emerald-700" />
        <StatCard label="Overdue" value={headline.vehicles_overdue} icon={AlertTriangle} tone="bg-red-100 text-red-700" />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <h2 className="font-semibold text-slate-900">Services completed per week</h2>
          <p className="text-sm text-slate-500">Last 8 weeks</p>
          <div className="mt-4 h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="week" tickLine={false} axisLine={false} fontSize={12} />
                <YAxis allowDecimals={false} tickLine={false} axisLine={false} fontSize={12} width={28} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} />
                <Bar dataKey="completed" name="Completed" fill="#0d9488" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-semibold text-slate-900">Records by status</h2>
          <div className="mt-5 space-y-4">
            {Object.entries(STATUS_STYLE).map(([key, style]) => (
              <div key={key}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="text-slate-600">{style.label}</span>
                  <span className="font-semibold text-slate-900">{byStatus[key]}</span>
                </div>
                <div className="h-2.5 rounded-full bg-slate-100">
                  <div className={`h-2.5 rounded-full ${style.bar}`} style={{ width: `${(byStatus[key] / totalRecords) * 100}%` }} />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-900">Records by technician</h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500">
                <th className="py-2 pr-4 font-medium">Technician</th>
                <th className="px-4 py-2 font-medium">Due</th>
                <th className="px-4 py-2 font-medium">Booked</th>
                <th className="px-4 py-2 font-medium">In service</th>
                <th className="px-4 py-2 font-medium">Completed</th>
                <th className="px-4 py-2 font-medium">Total</th>
              </tr>
            </thead>
            <tbody>
              {technicians.map((t) => (
                <tr key={t.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-3 pr-4 font-medium text-slate-900">{t.name}</td>
                  <td className="px-4 py-3">{t.due}</td>
                  <td className="px-4 py-3">{t.booked}</td>
                  <td className="px-4 py-3">{t.in_service}</td>
                  <td className="px-4 py-3">{t.completed}</td>
                  <td className="px-4 py-3 font-semibold">{t.total}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}