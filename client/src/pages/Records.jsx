import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Search, ChevronLeft, ChevronRight, ArrowUpDown } from 'lucide-react';
import { api } from '../api';
import { useAuth } from '../AuthContext';
import StatusBadge from '../components/StatusBadge';
import { ErrorBox, inputClass, ghostBtn } from '../components/ui';
import { formatDate } from '../utils';

const LIMIT = 10;

const SORT_OPTIONS = [
  ['updated_at', 'Sort: last update'],
  ['scheduled_date', 'Sort: scheduled date'],
  ['status', 'Sort: status'],
  ['registration_no', 'Sort: registration'],
  ['created_at', 'Sort: created'],
];

const STATUS_OPTIONS = [
  ['due', 'Due'],
  ['booked', 'Booked'],
  ['in_service', 'In service'],
  ['completed', 'Completed'],
];

const DEFAULT_FILTERS = {
  q: '', status: '', vehicle_id: '', technician_id: '',
  overdue: false, sort: 'updated_at', order: 'desc', page: 1,
};

export default function Records() {
  const { user } = useAuth();
  const isManager = user.role === 'manager';
  const navigate = useNavigate();

  const [filters, setFilters] = useState(DEFAULT_FILTERS);
  const [searchText, setSearchText] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [vehicles, setVehicles] = useState([]);
  const [technicians, setTechnicians] = useState([]);

  // Load the choices for the drop-downs once
  useEffect(() => {
    Promise.all([api('/api/vehicles?archived=false'), api('/api/vehicles?archived=true')])
      .then(([active, archived]) =>
        setVehicles(
          [...active.vehicles, ...archived.vehicles].sort((a, b) =>
            a.registration_no.localeCompare(b.registration_no)
          )
        )
      )
      .catch(() => {});
    if (isManager) {
      api('/api/users/technicians').then((d) => setTechnicians(d.technicians)).catch(() => {});
    }
  }, [isManager]);

  // Wait until the person stops typing before searching
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((f) => (f.q === searchText.trim() ? f : { ...f, q: searchText.trim(), page: 1 }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchText]);

  // Fetch one page of records whenever a filter changes.
  // The server does all the searching, filtering, sorting and paging.
  useEffect(() => {
    let stale = false;
    const params = new URLSearchParams({
      sort: filters.sort,
      order: filters.order,
      page: String(filters.page),
      limit: String(LIMIT),
    });
    if (filters.q) params.set('q', filters.q);
    if (filters.status) params.set('status', filters.status);
    if (filters.vehicle_id) params.set('vehicle_id', filters.vehicle_id);
    if (filters.technician_id) params.set('technician_id', filters.technician_id);
    if (filters.overdue) params.set('overdue', 'true');

    api(`/api/service-records?${params}`)
      .then((d) => {
        if (!stale) {
          setResult(d);
          setError('');
        }
      })
      .catch((e) => {
        if (!stale) setError(e.message);
      });
    return () => {
      stale = true;
    };
  }, [filters]);

  // Changing a filter always goes back to page 1
  const change = (patch) => setFilters((f) => ({ ...f, page: 1, ...patch }));
  const goToPage = (page) => setFilters((f) => ({ ...f, page }));

  function clearFilters() {
    setSearchText('');
    setFilters(DEFAULT_FILTERS);
  }

  const records = result ? result.records : [];
  const total = result ? result.total : 0;
  const page = result ? result.page : 1;
  const totalPages = result ? result.total_pages : 1;
  const from = total === 0 ? 0 : (page - 1) * LIMIT + 1;
  const to = Math.min(page * LIMIT, total);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">{isManager ? 'Service records' : 'My work'}</h1>
        <p className="text-slate-500">
          {isManager ? 'Every service job across the fleet.' : 'The service records assigned to you.'}
        </p>
      </div>

      <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
        <div className="relative">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            className={`${inputClass} pl-9`}
            placeholder="Search the work, registration, make or model"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
          />
        </div>

        <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <select className={inputClass} value={filters.status} onChange={(e) => change({ status: e.target.value })}>
            <option value="">All statuses</option>
            {STATUS_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <select className={inputClass} value={filters.vehicle_id} onChange={(e) => change({ vehicle_id: e.target.value })}>
            <option value="">All vehicles</option>
            {vehicles.map((v) => (
              <option key={v.id} value={v.id}>{v.registration_no}</option>
            ))}
          </select>
          {isManager && (
            <select className={inputClass} value={filters.technician_id} onChange={(e) => change({ technician_id: e.target.value })}>
              <option value="">All technicians</option>
              {technicians.map((t) => (
                <option key={t.id} value={t.id}>{t.name}</option>
              ))}
            </select>
          )}
          <select className={inputClass} value={filters.sort} onChange={(e) => change({ sort: e.target.value })}>
            {SORT_OPTIONS.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input
              type="checkbox"
              checked={filters.overdue}
              onChange={(e) => change({ overdue: e.target.checked })}
              className="h-4 w-4 rounded border-slate-300 accent-teal-600"
            />
            Overdue only
          </label>
          <button
            className={ghostBtn}
            onClick={() => change({ order: filters.order === 'asc' ? 'desc' : 'asc' })}
          >
            <ArrowUpDown size={15} /> {filters.order === 'asc' ? 'Oldest first' : 'Newest first'}
          </button>
          <button className="text-sm font-medium text-teal-700 hover:underline" onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      </div>

      <ErrorBox message={error} />
      {!result && !error && <p className="text-slate-500">Loading records…</p>}

      {result && records.length === 0 && (
        <p className="rounded-2xl bg-white p-8 text-center text-slate-500 ring-1 ring-slate-200">
          No service records match.
        </p>
      )}

      {records.length > 0 && (
        <div className="overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-slate-500">
                  <th className="px-4 py-3 font-medium">Vehicle</th>
                  <th className="px-4 py-3 font-medium">Work</th>
                  <th className="px-4 py-3 font-medium">Status</th>
                  <th className="px-4 py-3 font-medium">Technicians</th>
                  <th className="px-4 py-3 font-medium">Scheduled</th>
                  <th className="px-4 py-3 font-medium">Updated</th>
                </tr>
              </thead>
              <tbody>
                {records.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => navigate(`/records/${r.id}`)}
                    className="cursor-pointer border-b border-slate-100 last:border-0 hover:bg-slate-50"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{r.registration_no}</p>
                      <p className="text-xs text-slate-500">{r.make} {r.model}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <Link to={`/records/${r.id}`} className="font-medium text-slate-900 hover:text-teal-700">
                        {r.description}
                      </Link>
                    </td>
                    <td className="px-4 py-3"><StatusBadge status={r.status} overdue={r.is_overdue} /></td>
                    <td className="px-4 py-3 text-slate-600">{r.technicians.join(', ') || '—'}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(r.scheduled_date)}</td>
                    <td className="px-4 py-3 text-slate-600">{formatDate(r.updated_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-sm">
            <p className="text-slate-500">
              Showing <span className="font-semibold text-slate-900">{from}–{to}</span> of{' '}
              <span className="font-semibold text-slate-900">{total}</span> records
            </p>
            <div className="flex items-center gap-2">
              <button className={ghostBtn} disabled={page <= 1} onClick={() => goToPage(page - 1)}>
                <ChevronLeft size={15} /> Previous
              </button>
              <span className="text-slate-600">Page {page} of {totalPages}</span>
              <button className={ghostBtn} disabled={page >= totalPages} onClick={() => goToPage(page + 1)}>
                Next <ChevronRight size={15} />
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}