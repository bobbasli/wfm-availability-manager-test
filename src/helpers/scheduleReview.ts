import { unionIntervals, type Interval } from '../domain/capacity';
import { readTimestamp, formatHistoryTimestamp } from '../domain/history';
import { clipped, comparisonPeriods, readOriginalAvailability } from './availabilityComparison';
import { subtract } from './editorComparison';
import { isRecord, object } from './response';

export function shiftsFor(data: unknown, user: string, schedule: string): Interval[] | null {
  if (
    !isRecord(data) ||
    data.downloadUrl ||
    (data.status !== undefined && data.status !== 'Complete')
  )
    return null;
  const rows = object(data.result ?? data).agentSchedules;
  if (!Array.isArray(rows)) return null;
  const match = rows.filter((r: unknown) => object(object(r).user).id === user);
  if (match.length !== 1 || !Array.isArray(match[0].shifts)) return null;
  const spans: Interval[] = [];
  for (const shift of match[0].shifts) {
    if (!isRecord(shift) || (shift.schedule != null && object(shift.schedule).id !== schedule))
      return null;
    const stamp = readTimestamp(shift.startDate),
      minutes = shift.lengthMinutes;
    if (!stamp || typeof minutes !== 'number' || !Number.isSafeInteger(minutes) || minutes <= 0)
      return null;
    const start = Date.parse(stamp);
    spans.push([start, start + minutes * 60000]);
  }
  return unionIntervals(spans);
}

export function reviewAvailability(
  original: unknown,
  latest: unknown,
  shifts: Interval[] | null,
  range: { startDate: string; endDate: string },
) {
  const start = Date.parse(range.startDate),
    end = Date.parse(range.endDate);
  const source = readOriginalAvailability(original);
  const saved = comparisonPeriods(object(latest).entities);
  const before = source.periods && clipped(source.periods, start, end);
  const after = saved && clipped(saved, start, end);
  const added = before && after ? subtract(after, before) : null;
  const removed = before && after ? subtract(before, after) : null;
  const overlap = after && shifts ? subtract(after, subtract(after, shifts)) : null;
  return {
    added,
    removed,
    overlap,
    changed: added && removed ? Boolean(added.length || removed.length) : null,
    reason:
      source.considered === false
        ? 'Niet gebruikt'
        : !saved
          ? 'Latest Saved ontbreekt'
          : !before
            ? 'Original ontbreekt'
            : '',
  };
}

export function reviewPeriods(list: Interval[]) {
  const stamp = (instant: number) => formatHistoryTimestamp(new Date(instant).toISOString());
  return list.map(([a, b]) => stamp(a) + ' – ' + stamp(b)).join(' · ');
}
