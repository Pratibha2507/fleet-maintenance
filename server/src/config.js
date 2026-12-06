// Settings shared by several files, so each one lives in exactly one place.

// A service record that stays 'due' for longer than this many days
// without being booked counts as overdue.
module.exports = { OVERDUE_GRACE_DAYS: 7 };