import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ArrowLeft, Pencil, Gauge, Plus, Archive, ArchiveRestore } from 'lucide-react';
import { api } from '../api';
import Modal from '../components/Modal';
import HealthBar from '../components/HealthBar';
import StatusBadge from '../components/StatusBadge';
import { Field, ErrorBox, inputClass, primaryBtn, ghostBtn } from '../components/ui';
import { formatDate, formatKm } from '../utils';

export default function VehicleDetail() {
  const { id } = useParams();
  const [vehicle, setVehicle] = useState(null);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState('');
  const [modal, setModal] = useState(null); // 'edit', 'odometer' or 'record'
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [v, h] = await Promise.all([
        api(`/api/vehicles/${id}`),
        api(`/api/service-records?vehicle_id=${id}&limit=100&sort=created_at&order=desc`),
      ]);
      setVehicle(v.vehicle);
      setHistory(h.records);
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (error) return <p className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>;
  if (!vehicle || !history) return <p className="text-slate-500">Loading vehicle…</p>;

  const setField = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  function openModal(kind) {
    setFormError('');
    if (kind === 'edit') {
      setForm({
        registration_no: vehicle.registration_no,
        make: vehicle.make,
        model: vehicle.model,
        interval_days: String(vehicle.interval_days),
        interval_km: String(vehicle.interval_km),
      });
    }
    if (kind === 'odometer') setForm({ reading_km: String(vehicle.current_odometer) });
    if (kind === 'record') setForm({ description: '' });
    setModal(kind);
  }

  async function submit(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      if (modal === 'edit') {
        await api(`/api/vehicles/${id}`, {
          method: 'PATCH',
          body: {
            registration_no: form.registration_no,
            make: form.make,
            model: form.model,
            interval_days: Number(form.interval_days),
            interval_km: Number(form.interval_km),
          },
        });
      }
      if (modal === 'odometer') {
        await api('/api/odometer/readings', {
          method: 'POST',
          body: { vehicle_id: id, reading_km: Number(form.reading_km) },
        });
      }
      if (modal === 'record') {
        await api('/api/service-records', {
          method: 'POST',
          body: { vehicle_id: id, description: form.description },
        });
      }
      setModal(null);
      await load();
      // A new reading or record can change the alert count
      window.dispatchEvent(new Event('alerts-changed'));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function toggleArchive() {
    const archive = !vehicle.is_archived;
    if (archive && !window.confirm(`Archive ${vehicle.registration_no}? It leaves the fleet view, but its history is kept.`)) {
      return;
    }
    try {
      await api(`/api/vehicles/${id}/${archive ? 'archive' : 'restore'}`, { method: 'POST' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const facts = [
    ['Odometer', formatKm(vehicle.current_odometer)],
    ['Last service', `${formatDate(vehicle.last_service_date)} at ${formatKm(vehicle.last_service_odometer)}`],
    ['Service every', `${vehicle.interval_days} days or ${formatKm(vehicle.interval_km)}`],
  ];

  return (
    <div className="space-y-6">
      <Link to="/vehicles" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft size={16} /> All vehicles
      </Link>

      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold text-slate-900">{vehicle.registration_no}</h1>
              {vehicle.is_archived && (
                <span className="rounded-full bg-slate-200 px-2.5 py-0.5 text-xs font-semibold text-slate-700">Archived</span>
              )}
            </div>
            <p className="text-slate-500">{vehicle.make} {vehicle.model}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button className={ghostBtn} onClick={() => openModal('edit')}><Pencil size={15} /> Edit</button>
            {!vehicle.is_archived && (
              <>
                <button className={ghostBtn} onClick={() => openModal('odometer')}><Gauge size={15} /> Record odometer</button>
                <button className={primaryBtn} onClick={() => openModal('record')}><Plus size={15} /> New service record</button>
              </>
            )}
            <button className={ghostBtn} onClick={toggleArchive}>
              {vehicle.is_archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}
              {vehicle.is_archived ? 'Restore' : 'Archive'}
            </button>
          </div>
        </div>

        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <HealthBar vehicle={vehicle} />
          <dl className="space-y-2 text-sm">
            {facts.map(([label, value]) => (
              <div key={label} className="flex justify-between gap-4">
                <dt className="text-slate-500">{label}</dt>
                <dd className="text-right font-medium text-slate-900">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>

      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <h2 className="font-semibold text-slate-900">Service history</h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-slate-500">No service records yet.</p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-slate-500">
                  <th className="py-2 pr-4 font-medium">Work</th>
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Technicians</th>
                  <th className="px-4 py-2 font-medium">Scheduled</th>
                  <th className="px-4 py-2 font-medium">Completed</th>
                </tr>
              </thead>
              <tbody>
                {history.map((r) => (
                  <tr key={r.id} className="border-b border-slate-100 last:border-0">
                    <td className="py-3 pr-4">
                      <Link to={`/records/${r.id}`} className="font-medium text-slate-900 hover:text-teal-700">
                        {r.description}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} overdue={r.is_overdue} /></td>
                    <td className="px-4 py-3 text-slate-600">{r.technicians.join(', ') || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(r.scheduled_date)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(r.completed_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {modal === 'edit' && (
        <Modal title="Edit vehicle" onClose={() => setModal(null)}>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Registration number">
              <input className={inputClass} required value={form.registration_no} onChange={setField('registration_no')} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Make"><input className={inputClass} required value={form.make} onChange={setField('make')} /></Field>
              <Field label="Model"><input className={inputClass} required value={form.model} onChange={setField('model')} /></Field>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Service every (days)">
                <input className={inputClass} type="number" min="1" required value={form.interval_days} onChange={setField('interval_days')} />
              </Field>
              <Field label="Service every (km)">
                <input className={inputClass} type="number" min="1" required value={form.interval_km} onChange={setField('interval_km')} />
              </Field>
            </div>
            <ErrorBox message={formError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={ghostBtn} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'odometer' && (
        <Modal title="Record an odometer reading" onClose={() => setModal(null)}>
          <form onSubmit={submit} className="space-y-3">
            <Field label="New reading (km)" hint={`It cannot be lower than the latest recorded reading (currently ${formatKm(vehicle.current_odometer)}).`}>
              <input className={inputClass} type="number" min="0" required value={form.reading_km} onChange={setField('reading_km')} />
            </Field>
            <ErrorBox message={formError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={ghostBtn} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Save reading'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'record' && (
        <Modal title="New service record" onClose={() => setModal(null)}>
          <form onSubmit={submit} className="space-y-3">
            <Field label="Work to be done">
              <textarea className={inputClass} rows={3} required value={form.description} onChange={setField('description')} />
            </Field>
            <ErrorBox message={formError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={ghostBtn} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Create record'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}