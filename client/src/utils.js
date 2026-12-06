// Small helpers for dates, distances and the vehicle health calculation.

// Reads "2026-12-20" (a date) or a full timestamp into a Date.
export function parseDate(value) {
  if (!value) return null;
  return new Date(value.length === 10 ? `${value}T00:00:00` : value);
}

export function formatDate(value) {
  const d = parseDate(value);
  return d ? d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';
}

export function formatDateTime(value) {
  const d = parseDate(value);
  return d
    ? d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    : '—';
}

export function formatKm(n) {
  return `${Number(n).toLocaleString('en-IN')} km`;
}

// How close is a vehicle to its next service?
// A vehicle is due when EITHER interval is used up, so the larger of the two
// ratios decides.
export function vehicleHealth(v) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  const daysUsed = Math.floor((today - parseDate(v.last_service_date)) / 86400000);
  const kmUsed = v.current_odometer - v.last_service_odometer;
  const daysLeft = v.interval_days - daysUsed;
  const kmLeft = v.interval_km - kmUsed;

  const ratio = Math.max(daysUsed / v.interval_days, kmUsed / v.interval_km);
  const percentUsed = Math.max(0, Math.min(100, Math.round(ratio * 100)));

  let state = 'ok';
  if (ratio >= 1) state = 'due';
  else if (ratio >= 0.8) state = 'soon';

  let text;
  if (state === 'due') {
    const parts = [];
    if (daysLeft === 0) parts.push('date interval reached today');
    if (daysLeft < 0) parts.push(`date interval passed ${-daysLeft} days ago`);
    if (kmLeft === 0) parts.push('mileage interval reached');
    if (kmLeft < 0) parts.push(`mileage interval passed by ${formatKm(-kmLeft)}`);
    text = parts.join(' · ');
  } else {
    text = `Next service in ${daysLeft} days or ${formatKm(kmLeft)}, whichever comes first`;
  }

  return { state, percentUsed, text };
}