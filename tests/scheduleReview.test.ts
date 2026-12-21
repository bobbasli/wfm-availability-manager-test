import { it, expect, vi } from 'vitest';
import { ref, effectScope } from 'vue';
import { useScheduleReview } from '../src/composables/useScheduleReview';
import { reviewAvailability, shiftsFor, reviewPeriods } from '../src/helpers/scheduleReview';
import { GenesysHttpError, type RequestFunction } from '../src/services/genesysApi';
const span = (hour: number, lengthMinutes = 60) => ({
  startDate: new Date(Date.UTC(2026, 11, 28, hour)).toISOString(),
  lengthMinutes,
});
const range = { startDate: '2026-12-27T23:00:00Z', endDate: '2027-01-03T23:00:00Z' };
const original = {
  consideredInScheduleGeneration: true,
  scheduleGenerationUnavailableTimes: [{ timeSpan: span(8) }],
};
const latest = { entities: [{ timeSpan: span(9) }] };
const shift = { startDate: span(9).startDate, lengthMinutes: 120 };
const row = { user: { id: 'x' }, shifts: [shift, shift] };
const response = { status: 'Complete', result: { agentSchedules: [row] } };
const shifts = shiftsFor(response, 'x', 's');
it('herkent verschuiving zonder nettoverschil en telt dubbele diensten eenmaal', () => {
  const r = reviewAvailability(original, latest, shifts, range);
  expect(r.changed).toBe(true);
  expect(r.overlap).toEqual([[Date.parse(span(9).startDate), Date.parse(span(10).startDate)]]);
  expect(reviewPeriods(r.overlap ?? [])).toBe('28-12-2026 10:00 – 28-12-2026 11:00');
  expect(r.added).toEqual(r.overlap);
  expect(r.removed).toHaveLength(1);
});
it('toont ook een bestaand conflict bij gelijke beschikbaarheid', () => {
  expect(
    reviewAvailability(
      { ...original, scheduleGenerationUnavailableTimes: latest.entities },
      latest,
      shifts,
      range,
    ),
  ).toMatchObject({ changed: false, overlap: [expect.any(Array)] });
});
it('houdt niet gebruikt onafhankelijk van overlap en ontbrekende bronnen onbekend', () => {
  expect(
    reviewAvailability({ consideredInScheduleGeneration: false }, latest, shifts, range),
  ).toMatchObject({ changed: null, reason: 'Niet gebruikt', overlap: [expect.any(Array)] });
  expect(reviewAvailability(original, null, shifts, range)).toMatchObject({
    changed: null,
    overlap: null,
  });
  expect(reviewAvailability(original, latest, null, range)).toMatchObject({
    changed: true,
    overlap: null,
  });
});
it('knipt op de weekgrens en sluit aansluitende perioden uit', () => {
  const r = reviewAvailability(
    original,
    { entities: [{ timeSpan: span(-2, 120) }] },
    [[Date.parse(span(-2).startDate), Date.parse(span(0).startDate)]],
    range,
  );
  expect(r.overlap).toEqual([[Date.parse(range.startDate), Date.parse(span(0).startDate)]]);
  expect(
    reviewAvailability(
      original,
      { entities: original.scheduleGenerationUnavailableTimes },
      shifts,
      range,
    ).overlap,
  ).toEqual([]);
});
it.each([
  { status: 'Processing', result: response.result },
  { downloadUrl: 'x' },
  { agentSchedules: [row, row] },
  { agentSchedules: [{ ...row, user: { id: 'y' } }] },
  { agentSchedules: [{ ...row, shifts: [{ ...shift, schedule: { id: 'another' } }] }] },
  { agentSchedules: [{ ...row, shifts: [{}] }] },
])('behandelt een onbevestigde dienst niet als conflictvrij %j', (data) => {
  expect(shiftsFor(data, 'x', 's')).toBeNull();
});
const candidate = { id: 's', weekDate: '2026-12-28', published: false };
function setup(extra?: RequestFunction) {
  const scope = effectScope();
  const ctx = {
    agents: ref([{ id: 'x' }, { id: 'y' }]),
    start: ref('2026-12-28'),
    end: ref('2027-01-03'),
    token: ref('fake'),
    region: ref('region'),
    businessUnit: ref('bu'),
    managementUnit: ref('mu'),
  };
  const request = vi.fn<RequestFunction>(async (path, m, b, s, d) => {
    if (path.endsWith('/schedules?includeOnlyPublished=false'))
      return { entities: [candidate, { ...candidate, id: 'p', published: true }] };
    if (extra) return extra(path, m, b, s, d);
    if (path.endsWith('/schedules/s')) return candidate;
    if (path.endsWith('/agentschedules/query')) return response;
    if (path.endsWith('/unavailabletimes/query')) return latest;
    return original;
  });
  const review = scope.run(() => useScheduleReview(request, ctx))!;
  return { review, ctx, request, scope };
}
it('controleert de MU op aanvraag zonder audit of ruwe API-diagnose en wist bij wisselen', async () => {
  const { review, ctx, request, scope } = setup();
  expect(request).not.toHaveBeenCalled();
  await review.run(true);
  expect(review.candidates.value.map((c) => c.id)).toEqual(['s']);
  review.draftOnly.value = false;
  expect(review.candidates.value).toHaveLength(2);
  review.selected.value = 's';
  await review.run(false);
  expect(request.mock.calls).toHaveLength(7);
  expect(request.mock.calls.every((c) => c[4] === false && !c[0].includes('/audits'))).toBe(true);
  expect(request.mock.calls[2][2]).toEqual({ managementUnitId: 'mu', userIds: ['x', 'y'] });
  expect(review.rows.value.map((r) => r.overlap?.length)).toEqual([1, undefined]);
  ctx.managementUnit.value = 'other';
  expect(review.rows.value).toEqual([]);
  expect(review.selected.value).toBe('');
  scope.stop();
});
it('breekt af bij intussen gepubliceerd rooster', async () => {
  const { review, request } = setup(async () => ({ ...candidate, published: true }));
  await review.run(true);
  review.selected.value = 's';
  await review.run(false);
  expect(request).toHaveBeenCalledTimes(2);
  expect(review.message.value).toContain('gewijzigd');
});
it('verwerpt een late reactie na weekwisseling', async () => {
  let finish!: (v: unknown) => void;
  const { review, ctx, request } = setup(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      }),
  );
  await review.run(true);
  review.selected.value = 's';
  const pending = review.run(false);
  ctx.start.value = '2027-01-04';
  finish(candidate);
  await pending;
  expect(request).toHaveBeenCalledTimes(2);
  expect(review.rows.value).toEqual([]);
  expect(review.busy.value).toBe(false);
});
it('begrenst herhaling en respecteert Retry-After', async () => {
  vi.useFakeTimers();
  try {
    const { review, request } = setup(async () => {
      throw new GenesysHttpError(429, 'Limiet', Date.now() + 5000);
    });
    await review.run(true);
    review.selected.value = 's';
    const task = review.run(false);
    await vi.advanceTimersByTimeAsync(15000);
    await task;
    await review.run(false);
    expect(request).toHaveBeenCalledTimes(5);
    expect(review.message.value).toContain('Wacht');
  } finally {
    vi.useRealTimers();
  }
});
it('hervat na vijf medewerkers bij precies het geweigerde verzoek', async () => {
  vi.useFakeTimers();
  try {
    let originals = 0;
    const { ctx, review, request } = setup(async (path) => {
      if (path.endsWith('/schedules/s')) return candidate;
      if (path.endsWith('/agentschedules/query')) return response;
      if (path.endsWith('/unavailabletimes/query')) return latest;
      if (++originals === 6) throw new GenesysHttpError(429, 'Limiet', Date.now() + 24000);
      return original;
    });
    ctx.agents.value = Array.from({ length: 7 }, (_, i) => ({ id: String(i) }));
    await review.run(true);
    review.selected.value = 's';
    const task = review.run(false);
    await vi.advanceTimersByTimeAsync(4999);
    expect(review.rows.value).toHaveLength(4);
    await vi.advanceTimersByTimeAsync(1);
    expect(review.rows.value).toHaveLength(5);
    expect(review.message.value).toContain('Original');
    expect(review.message.value).toContain('24 s');
    await vi.advanceTimersByTimeAsync(23999);
    expect(originals).toBe(6);
    await vi.advanceTimersByTimeAsync(1);
    await task;
    expect(originals).toBe(8);
    expect(review.rows.value.map((r) => r.id)).toEqual(ctx.agents.value.map((a) => a.id));
    expect(request.mock.calls.filter(([p]) => p.endsWith('/unavailabletimes/query'))).toHaveLength(
      7,
    );
    expect(
      request.mock.calls.filter(([p]) => p.endsWith('/agentschedules/query')).map((c) => c[2]),
    ).toEqual([
      { managementUnitId: 'mu', userIds: ['0', '1', '2', '3'] },
      { managementUnitId: 'mu', userIds: ['4', '5', '6'] },
    ]);
  } finally {
    vi.useRealTimers();
  }
});
it('annuleert het aftellen zonder vervolgverzoeken', async () => {
  vi.useFakeTimers();
  try {
    const { review, request } = setup(async () => {
      throw new GenesysHttpError(429, 'Limiet');
    });
    await review.run(true);
    review.selected.value = 's';
    const task = review.run(false);
    await vi.advanceTimersByTimeAsync(1000);
    review.cancel();
    await task;
    await vi.advanceTimersByTimeAsync(30000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(review.message.value).toContain('gestopt');
  } finally {
    vi.useRealTimers();
  }
});
