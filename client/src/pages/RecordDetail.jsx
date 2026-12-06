import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ArrowLeft, Pencil, Plus, ArrowRight, UserPlus, UserMinus, StickyNote,
  Play, CheckCircle2, CalendarCheck, Check, X, AlertTriangle,
} from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import Modal from '../components/Modal';
import StatusBadge from '../components/StatusBadge';
import { Field, ErrorBox, inputClass, primaryBtn, ghostBtn } from '../components/ui';
import { formatDate, formatDateTime } from '../utils';

const STEPS = [
  ['due', 'Due'],
  ['booked', 'Booked'],
  ['in_service', 'In service'],
  ['completed', 'Completed'],
];
const LABELS = Object.fromEntries(STEPS);

const EVENT_STYLE = {
  created: { icon: Plus, tone: 'bg-slate-100 text-slate-600' },
  status_change: { icon: ArrowRight, tone: 'bg-teal-100 text-teal-700' },
  assigned: { icon: UserPlus, tone: 'bg-sky-100 text-sky-700' },
  unassigned: { icon: UserMinus, tone: 'bg-amber-100 text-amber-700' },
  note: { icon: StickyNote, tone: 'bg-violet-100 text-violet-700' },
};

// One line of text for each kind of timeline event
function describe(e) {
  switch (e.event_type) {
    case 'created': return 'Record created and marked Due';
    case 'status_change': return `Status changed from ${LABELS[e.old_value]} to ${LABELS[e.new_value]}`;
    case 'assigned': return `${e.new_value} was assigned`;
    case 'unassigned': return `${e.old_value} was unassigned`;
    case 'note': return e.note;
    default: return e.event_type;
  }
}

// Today as YYYY-MM-DD in the local time zone (for the date picker)
function todayLocal() {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 10);
}

export default function RecordDetail() {
  const { id } = useParams();
  const { user } = useAuth();
  const isManager = user.role === 'manager';

  const [data, setData] = useState(null);
  const [allTechs, setAllTechs] = useState([]);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [busy, setBusy] = useState(false);
  const [modal, setModal] = useState(null); // 'book' or 'description'
  const [form, setForm] = useState({});
  const [formError, setFormError] = useState('');
  const [note, setNote] = useState('');
  const [assignId, setAssignId] = useState('');

  const load = useCallback(async () => {
    try {
      setData(await api(`/api/service-records/${id}`));
      setError('');
    } catch (err) {
      setError(err.message);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (isManager) {
      api('/api/users/technicians').then((d) => setAllTechs(d.technicians)).catch(() => {});
    }
  }, [isManager]);

  // Runs one action. On success it reloads the record and refreshes the alert
  // badge; on failure it shows the server's message (in the pop-up or the page).
  async function run(action, showError = setActionError) {
    setActionError('');
    setBusy(true);
    try {
      await action();
      await load();
      window.dispatchEvent(new Event('alerts-changed'));
      return true;
    } catch (err) {
      showError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  if (error) return <p className="rounded-xl bg-red-50 p-4 text-red-700">{error}</p>;
  if (!data) return <p className="text-slate-500">Loading record…</p>;

  const { record, timeline, technicians } = data;
  const assignedIds = new Set(technicians.map((t) => t.id));
  const available = allTechs.filter((t) => !assignedIds.has(t.id));
  const isCompleted = record.status === 'completed';
  const currentStep = STEPS.findIndex(([key]) => key === record.status);

  const moveTo = (status, extra = {}) =>
    api(`/api/service-records/${id}/status`, { method: 'POST', body: { status, ...extra } });

  function openModal(kind) {
    setFormError('');
    if (kind === 'book') setForm({ scheduled_date: todayLocal(), technician_id: '' });
    if (kind === 'description') setForm({ description: record.description });
    setModal(kind);
  }

  async function submitBooking(e) {
    e.preventDefault();
    setFormError('');
    if (technicians.length === 0 && !form.technician_id) {
      setFormError('Choose a technician to assign to this job.');
      return;
    }
    const body = { scheduled_date: form.scheduled_date };
    if (form.technician_id) body.technician_id = form.technician_id;
    const ok = await run(() => moveTo('booked', body), setFormError);
    if (ok) setModal(null);
  }

  async function submitDescription(e) {
    e.preventDefault();
    const ok = await run(
      () => api(`/api/service-records/${id}`, { method: 'PATCH', body: { description: form.description } }),
      setFormError
    );
    if (ok) setModal(null);
  }

  async function addNote(e) {
    e.preventDefault();
    const ok = await run(() => api(`/api/service-records/${id}/notes`, { method: 'POST', body: { note } }));
    if (ok) setNote('');
  }

  async function assign() {
    const ok = await run(() =>
      api(`/api/service-records/${id}/assignments`, { method: 'POST', body: { user_id: assignId } })
    );
    if (ok) setAssignId('');
  }

  function unassign(tech) {
    if (!window.confirm(`Remove ${tech.name} from this job?`)) return;
    run(() => api(`/api/service-records/${id}/assignments/${tech.id}`, { method: 'DELETE' }));
  }

  function complete() {
    if (!window.confirm("Mark this service as completed? This restarts the vehicle's date and mileage counters.")) return;
    run(() => moveTo('completed'));
  }

  const facts = [
    ['Scheduled for', formatDate(record.scheduled_date)],
    ['Due since', formatDate(record.due_since)],
    ['Completed', formatDate(record.completed_at)],
  ];

  return (
    <div className="space-y-6">
      <Link to="/records" className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-slate-900">
        <ArrowLeft size={16} /> {isManager ? 'All service records' : 'My work'}
      </Link>

      <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-3">
              {isManager ? (
                <Link to={`/vehicles/${record.vehicle_id}`} className="text-xl font-bold text-slate-900 hover:text-teal-700">
                  {record.registration_no}
                </Link>
              ) : (
                <span className="text-xl font-bold text-slate-900">{record.registration_no}</span>
              )}
              <StatusBadge status={record.status} overdue={record.is_overdue} />
            </div>
            <p className="text-slate-500">{record.make} {record.model}</p>
          </div>

          <div className="flex flex-wrap gap-2">
            {record.status === 'due' && isManager && (
              <button className={primaryBtn} onClick={() => openModal('book')} disabled={busy}>
                <CalendarCheck size={16} /> Book service
              </button>
            )}
            {record.status === 'booked' && (
              <button className={primaryBtn} onClick={() => run(() => moveTo('in_service'))} disabled={busy}>
                <Play size={16} /> Start work
              </button>
            )}
            {record.status === 'in_service' && (
              <button className={primaryBtn} onClick={complete} disabled={busy}>
                <CheckCircle2 size={16} /> Mark completed
              </button>
            )}
          </div>
        </div>

        <div className="mt-4 flex items-start gap-2">
          <p className="flex-1 text-slate-800">{record.description}</p>
          <button onClick={() => openModal('description')} title="Edit the description" className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <Pencil size={16} />
          </button>
        </div>

        {record.is_overdue && (
          <div className="mt-4 flex items-center gap-2 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800">
            <AlertTriangle size={18} />
            This service has been due since {formatDate(record.due_since)} and has not been booked.
          </div>
        )}

        {/* The lifecycle: where this record is, and what comes next */}
        <ol className="mt-6 flex items-center">
          {STEPS.map(([key, label], index) => {
            const done = index < currentStep || (isCompleted && index === currentStep);
            const current = index === currentStep && !isCompleted;
            return (
              <li key={key} className="flex flex-1 items-center last:flex-none">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                      done ? 'bg-teal-600 text-white' : current ? 'bg-teal-100 text-teal-800 ring-2 ring-teal-600' : 'bg-slate-100 text-slate-400'
                    }`}
                  >
                    {done ? <Check size={14} /> : index + 1}
                  </span>
                  <span className={`text-sm ${current || done ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>{label}</span>
                </div>
                {index < STEPS.length - 1 && (
                  <span className={`mx-3 h-0.5 flex-1 ${index < currentStep ? 'bg-teal-600' : 'bg-slate-200'}`} />
                )}
              </li>
            );
          })}
        </ol>

        <dl className="mt-6 grid gap-3 border-t border-slate-100 pt-4 text-sm sm:grid-cols-3">
          {facts.map(([label, value]) => (
            <div key={label}>
              <dt className="text-slate-500">{label}</dt>
              <dd className="font-medium text-slate-900">{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <ErrorBox message={actionError} />

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200 lg:col-span-2">
          <h2 className="font-semibold text-slate-900">Timeline</h2>
          <p className="text-sm text-slate-500">A permanent record. Entries can never be edited or deleted.</p>

          <form onSubmit={addNote} className="mt-4 flex gap-2">
            <input
              className={inputClass}
              placeholder="Add a note…"
              value={note}
              maxLength={1000}
              onChange={(e) => setNote(e.target.value)}
            />
            <button type="submit" className={primaryBtn} disabled={busy || note.trim() === ''}>Add note</button>
          </form>

          <ol className="mt-6 space-y-5">
            {timeline.map((event) => {
              const style = EVENT_STYLE[event.event_type] || EVENT_STYLE.created;
              return (
                <li key={event.id} className="flex gap-3">
                  <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${style.tone}`}>
                    <style.icon size={15} />
                  </span>
                  <div className="min-w-0">
                    <p className={`text-sm ${event.event_type === 'note' ? 'whitespace-pre-wrap text-slate-800' : 'font-medium text-slate-900'}`}>
                      {describe(event)}
                    </p>
                    <p className="text-xs text-slate-500">
                      {event.actor_name || 'System'} · {formatDateTime(event.created_at)}
                    </p>
                  </div>
                </li>
              );
            })}
          </ol>
        </div>

        <div className="h-fit rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
          <h2 className="font-semibold text-slate-900">Technicians</h2>
          {technicians.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">No technician is assigned yet.</p>
          ) : (
            <ul className="mt-3 space-y-2">
              {technicians.map((t) => (
                <li key={t.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-sm">
                  <span className="font-medium text-slate-800">{t.name}</span>
                  {isManager && !isCompleted && (
                    <button onClick={() => unassign(t)} disabled={busy} title="Remove from this job" className="rounded-lg p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700">
                      <X size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}

          {isManager && !isCompleted && available.length > 0 && (
            <div className="mt-4 flex gap-2">
              <select className={inputClass} value={assignId} onChange={(e) => setAssignId(e.target.value)}>
                <option value="">Add a technician…</option>
                {available.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
              <button className={ghostBtn} onClick={assign} disabled={busy || !assignId}>
                <UserPlus size={15} />
              </button>
            </div>
          )}
        </div>
      </div>

      {modal === 'book' && (
        <Modal title="Book this service" onClose={() => setModal(null)}>
          <form onSubmit={submitBooking} className="space-y-3">
            <Field label="Scheduled date">
              <input
                className={inputClass}
                type="date"
                required
                min={todayLocal()}
                value={form.scheduled_date}
                onChange={(e) => setForm({ ...form, scheduled_date: e.target.value })}
              />
            </Field>
            <Field
              label={technicians.length > 0 ? 'Add another technician (optional)' : 'Technician'}
              hint={technicians.length > 0 ? `Already assigned: ${technicians.map((t) => t.name).join(', ')}` : 'Booking needs at least one technician.'}
            >
              <select
                className={inputClass}
                value={form.technician_id}
                onChange={(e) => setForm({ ...form, technician_id: e.target.value })}
              >
                <option value="">{technicians.length > 0 ? 'Keep the current technicians' : 'Choose a technician…'}</option>
                {available.map((t) => (
                  <option key={t.id} value={t.id}>{t.name}</option>
                ))}
              </select>
            </Field>
            <ErrorBox message={formError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={ghostBtn} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Booking…' : 'Book service'}</button>
            </div>
          </form>
        </Modal>
      )}

      {modal === 'description' && (
        <Modal title="Edit the work description" onClose={() => setModal(null)}>
          <form onSubmit={submitDescription} className="space-y-3">
            <Field label="Description of the work">
              <textarea
                className={inputClass}
                rows={4}
                required
                maxLength={2000}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </Field>
            <ErrorBox message={formError} />
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" className={ghostBtn} onClick={() => setModal(null)}>Cancel</button>
              <button type="submit" className={primaryBtn} disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}