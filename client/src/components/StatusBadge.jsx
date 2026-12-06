const STYLES = {
  due: 'bg-amber-100 text-amber-800',
  booked: 'bg-sky-100 text-sky-800',
  in_service: 'bg-violet-100 text-violet-800',
  completed: 'bg-emerald-100 text-emerald-800',
};
const LABELS = { due: 'Due', booked: 'Booked', in_service: 'In service', completed: 'Completed' };

// A coloured pill for a record's status. Overdue records show in red.
export default function StatusBadge({ status, overdue }) {
  const style = overdue ? 'bg-red-100 text-red-800' : STYLES[status];
  const label = overdue ? 'Overdue' : LABELS[status];
  return (
    <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${style}`}>
      {label}
    </span>
  );
}