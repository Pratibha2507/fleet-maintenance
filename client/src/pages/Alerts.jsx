import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BellRing, PartyPopper } from 'lucide-react';
import { api } from '../api';
import { ErrorBox, primaryBtn, ghostBtn } from '../components/ui';
import { formatDate } from '../utils';

export default function Alerts() {
  const [alerts, setAlerts] = useState(null);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    api('/api/alerts')
      .then((d) => setAlerts(d.alerts))
      .catch((e) => setError(e.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function dismiss(alert) {
    setError('');
    setBusyId(alert.id);
    try {
      await api(`/api/alerts/${alert.id}/dismiss`, { method: 'POST' });
      load();
      // Tells the sidebar badge to update straight away
      window.dispatchEvent(new Event('alerts-changed'));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Alerts</h1>
        <p className="text-slate-500">
          Services that stayed due past the grace period without being booked. A dismissed alert comes
          back if the vehicle becomes due again and is again left unbooked.
        </p>
      </div>

      <ErrorBox message={error} />
      {!alerts && !error && <p className="text-slate-500">Loading alerts…</p>}

      {alerts && alerts.length === 0 && (
        <div className="rounded-2xl bg-white p-10 text-center shadow-sm ring-1 ring-slate-200">
          <PartyPopper className="mx-auto text-teal-600" size={32} />
          <p className="mt-3 font-semibold text-slate-900">No overdue services</p>
          <p className="text-sm text-slate-500">Every vehicle that is due has been booked or dismissed.</p>
        </div>
      )}

      <div className="space-y-3">
        {(alerts || []).map((a) => (
          <div key={a.id} className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-red-200">
            <div className="flex items-start gap-3">
              <span className="rounded-xl bg-red-100 p-2 text-red-700"><BellRing size={20} /></span>
              <div>
                <p className="font-bold text-slate-900">
                  {a.registration_no} <span className="font-normal text-slate-500">· {a.make} {a.model}</span>
                </p>
                <p className="text-sm text-slate-700">{a.description}</p>
                <p className="mt-1 text-sm font-medium text-red-700">
                  Due since {formatDate(a.due_since)} ({a.days_due} days ago)
                </p>
              </div>
            </div>
            <div className="flex gap-2">
              <Link to={`/records/${a.id}`} className={primaryBtn}>Open and book</Link>
              <button className={ghostBtn} disabled={busyId === a.id} onClick={() => dismiss(a)}>
                {busyId === a.id ? 'Dismissing…' : 'Dismiss'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}