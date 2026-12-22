const WEEKDAYS = ['SUNDAY', 'MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const MONTHS = [
  'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE',
  'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER',
];

function nameIndex(names: string[], word: string): number {
  return names.findIndex((name) => word === name || word === name.slice(0, 3));
}

/** Correct a generated weekday only when the calendar supplies an unambiguous year. */
export function normalizeEventLabel(label: string, dates: string[]): string {
  const parts = /^([A-Z]+),?\s+([A-Z]+)\s+(\d{1,2})$/.exec(label.trim().toUpperCase());
  if (!parts || nameIndex(WEEKDAYS, parts[1]) < 0) return label;
  const month = nameIndex(MONTHS, parts[2] === 'SEPT' ? 'SEP' : parts[2]);
  if (month < 0) return label;

  const day = Number(parts[3]);
  const suffix = `-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  let match: Date | undefined;
  for (const iso of new Set(dates)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !iso.endsWith(suffix)) continue;
    const date = new Date(iso + 'T00:00:00Z');
    // Reject impossible dates, including those JavaScript rolls into the next month.
    if (!Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== iso) continue;
    if (match) return label;
    match = date;
  }

  if (!match) return label;
  return `${WEEKDAYS[match.getUTCDay()].slice(0, 3)} ${MONTHS[month].slice(0, 3)} ${day}`;
}
