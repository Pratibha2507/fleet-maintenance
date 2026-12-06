import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Plus, Archive, ArchiveRestore, Search } from 'lucide-react';
import { api } from '../api';
import Modal from '../components/Modal';
import HealthBar from '../components/HealthBar';
import { Field, ErrorBox, inputClass, primaryBtn, ghostBtn } from '../components/ui';
import { formatKm } from '../utils';

const EMPTY_FORM = {
  registration_no: '', make: '', model: '',
  current_odometer: '0', interval_days: '90', interval_km: '10000',
};

export default function Vehicles() {
  const [showArchived, setShowArchived] = useState(false);
  const [vehicles, setVehicles] = useState(null);
  const [search, setSearch] = useState('');
  const [error, setError] = useState('');
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [formError, setFormError] = useState('');
  const [busy, setBusy] = useState(false);
  const navigate = useNavigate();

  const load = useCallback(() => {
    setVehicles(null);
    setError('');
    api(`/api/vehicles?archived=${showArchived}`)
      .then((d) => setVehicles(d.vehicles))
      .catch((e) => setError(e.message));
  }, [showArchived]);

  useEffect(() => {
    load();
  }, [load]);

  const setField = (name) => (e) => setForm({ ...form, [name]: e.target.value });

  async function createVehicle(e) {
    e.preventDefault();
    setFormError('');
    setBusy(true);
    try {
      await api('/api/vehicles', {
        method: 'POST',
        body: {
          registration_no: form.registration_no,
          make: form.make,
          model: form.model,
          current_odometer: Number(form.current_odometer),
          interval_days: Number(form.interval_days),
          interval_km: Number(form.interval_km),
        },
      });
      setCreating(false);
      setForm(EMPTY_FORM);
      load();
      window.dispatchEvent(new Event('alerts-changed'));
    } catch (err) {
      setFormError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function setArchived(vehicle, archive) {
    if (archive && !window.confirm(`Archive ${vehicle.registration_no}? It leaves the fleet view, but its history is kept.`)) {
      return;
    }
    try {
      await api(`/api/vehicles/${vehicle.id}/${archive ? 'archive' : 'restore'}`, { method: 'POST' });
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const visible = (vehicles || []).filter((v) =>
    `${v.registration_no} ${v.make} ${v.model}`.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Vehicles</h1>
          <p className="text-slate-500">Your fleet and how close each vehicle is to its next service.</p>
        </div>
        <button className={primaryBtn} onClick={() => setCreating(true)}>
          <Plus size={16} /> Add vehicle
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-60 flex-1 sm:max-w-sm">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search by registration, make or model"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
        <div className="flex rounded-xl bg-slate-200/70 p-1 text-sm font-medium">
          {[[false, 'Active'], [true, 'Archived']].map(([value, label]) => (
            <button
              key={label}
              onClick={() => setShowArchived(value)}
              className={`rounded-lg px-4 py-1.5 transition ${
                showArchived === value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <ErrorBox message={error} />
      {!vehicles && !error && <p className="text-slate-500">Loading vehicles…</p>}
      {vehicles && visible.length === 0 && (
        <p className="rounded-2xl bg-white p-8 text-center text-slate-500 ring-1 ring-slate-200">
          No vehicles to show.
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((v) => (
          <div
            key={v.id}
            onClick={(e) => {
              // The registration link and the archive button do their own thing
              if (e.target.closest('a, button')) return;
              navigate(`/vehicles/${v.id}`);
            }}
            className="cursor-pointer rounded-2xl bg-white p-5 shadow-sm ring-1 ring-slate-200 transition hover:shadow-md hover:ring-teal-300"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <Link to={`/vehicles/${v.id}`} className="text-lg font-bold text-slate-900 hover:text-teal-700">
                  {v.registration_no}
                </Link>
                <p className="text-sm text-slate-500">{v.make} {v.model}</p>
              </div>
              <button
                onClick={() => setArchived(v, !showArchived)}
                title={showArchived ? 'Restore vehicle' : 'Archive vehicle'}
                className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                {showArchived ? <ArchiveRestore size={18} /> : <Archive size={18} />}
              </button>
            </div>
            <p className="mt-3 text-sm text-slate-600">{formatKm(v.current_odometer)} on the clock</p>
            <div className="mt-3">
              <HealthBar vehicle={v} />
            </div>
          </div>
        ))}
      </div>

      {creating && (
        <Modal title="Add a vehicle" onClose={() => setCreating(false)}>
          <form onSubmit={createVehicle} className="space-y-3">
            <Field label="Registration number">
              <input className={inputClass} required value={form.registration_no} onChange={setField('registration_no')} />
            </Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Make">
                <input className={inputClass} required value={form.make} onChange={setField('make')} />
              </Field>
              <Field label="Model">
                <input className={inputClass} required value={form.model} onChange={setField('model')} />
              </Field>
            </div>
            <Field label="Current odometer (km)">
              <input className={inputClass} type="number" min="0" required value={form.current_odometer} onChange={setField('current_odometer')} />
            </Field>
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
              <button type="button" className={ghostBtn} onClick={() => setCreating(false)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>
                {busy ? 'Saving…' : 'Add vehicle'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}
