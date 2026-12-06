import { vehicleHealth } from '../utils';

const TONES = {
  ok: { bar: 'bg-emerald-500', text: 'text-emerald-700', label: 'Healthy' },
  soon: { bar: 'bg-amber-500', text: 'text-amber-700', label: 'Due soon' },
  due: { bar: 'bg-red-500', text: 'text-red-700', label: 'Service due' },
};

// Shows how much of a vehicle's service interval is used up.
export default function HealthBar({ vehicle }) {
  const h = vehicleHealth(vehicle);
  const tone = TONES[h.state];
  return (
    <div>
      <div className="mb-1 flex justify-between text-xs">
        <span className={`font-semibold ${tone.text}`}>{tone.label}</span>
        <span className="text-slate-500">{h.percentUsed}% of interval used</span>
      </div>
      <div className="h-2 rounded-full bg-slate-100">
        <div className={`h-2 rounded-full ${tone.bar}`} style={{ width: `${h.percentUsed}%` }} />
      </div>
      <p className="mt-1.5 text-xs text-slate-500">{h.text}</p>
    </div>
  );
}