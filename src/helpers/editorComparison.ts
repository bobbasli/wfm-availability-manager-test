import { intervalHours, type Interval } from '../domain/capacity';
import { amsterdamToUtc, localParts } from '../domain/time';
import { clipped, comparisonPeriods } from './availabilityComparison';
import { clockTime, unavailableRecords } from './calendar';
import { addCalendarDays } from './week';
import type {
  OriginalAvailability,
  UnavailableBlock,
  ScheduleCandidate,
} from '../types/availability';

// Inputs are sorted unions of half-open intervals in absolute milliseconds.
export function subtract(source: Interval[], remove: Interval[]): Interval[] {
  const result: Interval[] = [];
  for (const [start, end] of source) {
    let cursor = start;
    for (const [a, b] of remove) {
      if (a >= end) break;
      if (b <= cursor) continue;
      if (a > cursor) result.push([cursor, a]);
      cursor = Math.max(cursor, b);
      if (cursor >= end) break;
    }
    if (cursor < end) result.push([cursor, end]);
  }
  return result;
}

export function coversDay(schedule: ScheduleCandidate, date: string) {
  const count = schedule.raw.weekCount;
  if (!schedule.weekId || date < schedule.weekId) return false;
  const weeks = count === undefined ? 1 : count;
  return (
    typeof weeks === 'number' &&
    Number.isInteger(weeks) &&
    weeks > 0 &&
    date < addCalendarDays(schedule.weekId, weeks * 7)
  );
}

export function dayDifference(
  date: string,
  original: OriginalAvailability,
  latest: unknown,
  block?: UnavailableBlock,
) {
  const start = amsterdamToUtc(date + 'T00:00'),
    end = amsterdamToUtc(addCalendarDays(date, 1) + 'T00:00');
  const periods = comparisonPeriods(unavailableRecords(latest));
  if (!original.considered || !original.periods || !periods) return null;
  const before = clipped(original.periods, start, end),
    after = clipped(periods, start, end);
  const selected = clipped(comparisonPeriods(block ? [block] : []) ?? [], start, end);
  if (block && (!selected.length || subtract(selected, after).length)) return null;
  const added = subtract(after, before),
    removed = subtract(before, after);
  const minutes = (ranges: Interval[]) => Math.round(intervalHours(ranges) * 60);
  const net = minutes(after) - minutes(before);
  const status =
    !added.length && !removed.length
      ? 'Gelijk aan Original'
      : !before.length
        ? 'Alleen in Latest Saved'
        : !after.length
          ? 'Alleen in Original'
          : 'Afwijkend van Original';
  const onlyLatest =
    selected.length > 0 && !before.some(([a, b]) => a < selected[0][1] && b > selected[0][0]);
  function time(t: number) {
    if (t === end) return '24:00';
    const label = clockTime(localParts(t).minute);
    if (end - start === 86400000 || localParts(t).minute < 120 || localParts(t).minute >= 180)
      return label;
    return label + (new Date(t).getUTCHours() === 0 ? ' CEST' : ' CET');
  }
  function bar([a, b]: Interval) {
    return {
      label: time(a) + '–' + time(b),
      style: {
        left: (100 * (a - start)) / (end - start) + '%',
        width: (100 * (b - a)) / (end - start) + '%',
      },
    };
  }
  const row = (name: string, values: Interval[], color: string) => ({
    name,
    bars: values.map(bar),
    minutes: minutes(values),
    color,
  });
  return {
    status,
    net,
    onlyLatest,
    selected: selected.map(bar),
    ticks: [0, 6, 12, 18, 24].map((hour) => {
      const t =
        hour === 24 ? end : amsterdamToUtc(date + 'T' + String(hour).padStart(2, '0') + ':00');
      return { label: time(t), left: (100 * (t - start)) / (end - start) + '%' };
    }),
    rows: [
      row('Original', before, 'bg-violet-500'),
      row('Latest Saved', after, 'bg-sky-600'),
      row('Toegevoegd', added, 'bg-blue-600'),
      row('Verdwenen', removed, 'bg-rose-600'),
    ],
  };
}
export function duration(minutes: number) {
  const h = Math.floor(minutes / 60),
    m = minutes % 60;
  return [h ? h + ' uur' : '', m ? m + ' min' : ''].filter(Boolean).join(' ') || '0 min';
}
