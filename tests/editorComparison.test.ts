import { expect, it } from 'vitest';
import { coversDay, dayDifference, duration } from '../src/helpers/editorComparison';
import { readOriginalAvailability } from '../src/helpers/availabilityComparison';
import type { UnavailableBlock } from '../src/types/availability';

const date = '2026-12-28';
const slot = (hour: number, lengthMinutes: number) => ({
  timeSpan: { startDate: new Date(Date.UTC(2026, 11, 28, hour - 1)).toISOString(), lengthMinutes },
});
const original = (slots: UnavailableBlock[], used = true) =>
  readOriginalAvailability({
    consideredInScheduleGeneration: used,
    scheduleGenerationUnavailableTimes: slots,
  });
const a = slot(9, 240);
it.each([
  {
    name: 'gelijk',
    before: [a],
    after: [a],
    totals: [240, 240, 0, 0],
    status: 'Gelijk aan Original',
  },
  { name: 'korter', before: [a], after: [slot(9, 60)], totals: [240, 60, 0, 180] },
  { name: 'langer', before: [a], after: [slot(9, 300)], totals: [240, 300, 60, 0] },
  { name: 'verschoven', before: [a], after: [slot(10, 240)], totals: [240, 240, 60, 60] },
  {
    name: 'nieuw',
    before: [],
    after: [a],
    totals: [0, 240, 240, 0],
    status: 'Alleen in Latest Saved',
  },
  {
    name: 'verwijderd',
    before: [a],
    after: [],
    totals: [240, 0, 0, 240],
    status: 'Alleen in Original',
  },
  {
    name: 'gesplitst',
    before: [a],
    after: [slot(9, 60), slot(12, 60)],
    totals: [240, 120, 0, 120],
  },
  {
    name: 'samengevoegd',
    before: [slot(9, 60), slot(12, 60)],
    after: [a],
    totals: [120, 240, 120, 0],
  },
  {
    name: 'overlap en aansluiting',
    before: [a],
    after: [slot(9, 120), slot(10, 120), slot(12, 60)],
    totals: [240, 240, 0, 0],
    status: 'Gelijk aan Original',
  },
  { name: 'nacht', before: [slot(23, 180)], after: [slot(23, 30)], totals: [60, 30, 0, 30] },
])('$name per dag', ({ before, after, totals, status }) => {
  const result = dayDifference(date, original(before), { entities: after }, after[0]);
  expect(result?.rows.map((r) => r.minutes)).toEqual(totals);
  expect(result?.net).toBe(totals[1] - totals[0]);
  expect(result?.status).toBe(status ?? 'Afwijkend van Original');
});
it('markeert uitsluitend de gekozen periode zonder koppeling aan een ander blok', () => {
  const b = slot(17, 45);
  const result = dayDifference(date, original([a]), { entities: [a, b] }, b);
  expect(result?.onlyLatest).toBe(true);
  expect(result?.selected.map((x) => x.label)).toEqual(['17:00–17:45']);
  expect(duration(105)).toBe('1 uur 45 min');
});
it.each([
  ['2026-03-29', '2026-03-28T23:00:00Z', 23],
  ['2026-10-25', '2026-10-24T22:00:00Z', 25],
] as const)('schaalt %s op verstreken tijd', (day, startDate, hours) => {
  const b = { timeSpan: { startDate, lengthMinutes: 1500 } };
  const result = dayDifference(day, original([b]), { entities: [b] }, b);
  expect(result?.rows[0].minutes).toBe(hours * 60);
  expect(result?.selected[0].style.width).toBe('100%');
});
it('onderscheidt het dubbele winteruur', () => {
  const b = { timeSpan: { startDate: '2026-10-25T00:15:00Z', lengthMinutes: 60 } };
  expect(dayDifference('2026-10-25', original([]), { entities: [b] }, b)?.selected[0].label).toBe(
    '02:15 CEST–02:15 CET',
  );
});
it('weigert ontbrekende of niet gebruikte gegevens', () => {
  expect(dayDifference(date, original([], false), { entities: [a] })).toBeNull();
  expect(dayDifference(date, readOriginalAvailability(null), { entities: [a] })).toBeNull();
  expect(dayDifference(date, original([a]), null)).toBeNull();
});
it('respecteert de startweek en de duur van een meerweeks rooster', () => {
  const schedule = { id: 's', weekId: '2026-12-21', raw: { weekCount: 2 } };
  expect(coversDay(schedule, date)).toBe(true);
  expect(coversDay(schedule, '2027-01-04')).toBe(false);
  expect(coversDay(schedule, '2026-12-20')).toBe(false);
});
