import { computed, ref, watch, onScopeDispose, type Ref } from 'vue';
import { localDayBounds } from '../domain/time';
import { createScheduleService } from '../services/availability';
import { GenesysHttpError, type RequestFunction } from '../services/genesysApi';
import { isRecord, object, text } from '../helpers/response';
import { coversDay } from '../helpers/editorComparison';
import { scheduleWeekId } from '../helpers/schedules';
import { reviewAvailability, shiftsFor } from '../helpers/scheduleReview';
import type { GenesysEntity } from '../types/genesys';
import type { ScheduleCandidate } from '../types/availability';

const batchSize = 4;
const batchPause = 5000;
function wait(ms: number, signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    signal.throwIfAborted();
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, ms);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

type Row = ReturnType<typeof reviewAvailability> & { id: string; name: string };
export function useScheduleReview(
  request: RequestFunction,
  context: {
    businessUnit: Ref<string>;
    managementUnit: Ref<string>;
    token: Ref<string>;
    region: Ref<string>;
    start: Ref<string>;
    end: Ref<string>;
    agents: Ref<GenesysEntity[]>;
  },
) {
  const { businessUnit, managementUnit, token, region, start, end, agents } = context;
  const options = ref<ScheduleCandidate[]>([]),
    selected = ref(''),
    draftOnly = ref(true);
  const candidates = computed(() =>
    options.value.filter((c) => !draftOnly.value || c.raw.published === false),
  );
  const rows = ref<Row[]>([]),
    busy = ref(false),
    message = ref('');
  let current: AbortController | undefined;
  let retryAt = 0;
  function reset() {
    current?.abort();
    current = undefined;
    busy.value = false;
    rows.value = [];
    message.value = '';
  }
  function cancel() {
    reset();
    message.value = 'Controle gestopt. Start opnieuw voor een volledig overzicht.';
  }
  watch(
    [businessUnit, managementUnit, token, region, start, end, agents],
    () => {
      reset();
      options.value = [];
      selected.value = '';
    },
    { flush: 'sync' },
  );
  watch(selected, reset, { flush: 'sync' });
  watch(
    draftOnly,
    () => {
      if (!candidates.value.some((c) => c.id === selected.value)) selected.value = '';
    },
    { flush: 'sync' },
  );
  onScopeDispose(reset);
  async function run(list: boolean) {
    if (busy.value || !businessUnit.value || !managementUnit.value || !token.value) return;
    if (Date.now() < retryAt) {
      message.value =
        'Verzoeklimiet bereikt. Wacht nog ' +
        Math.ceil((retryAt - Date.now()) / 1000) +
        ' seconden.';
      return;
    }
    const bu = businessUnit.value,
      mu = managementUnit.value;
    reset();
    if (list) {
      options.value = [];
      selected.value = '';
    }
    const controller = new AbortController();
    current = controller;
    busy.value = true;
    const { signal } = controller;
    async function pause(until: number, reason: string) {
      const previous = message.value;
      while (Date.now() < until) {
        signal.throwIfAborted();
        const remaining = until - Date.now();
        message.value = reason + ' · automatisch verder over ' + Math.ceil(remaining / 1000) + ' s';
        await wait(Math.min(remaining, 1000), signal);
      }
      signal.throwIfAborted();
      message.value = previous;
    }
    const api = createScheduleService(async (path, method, body) => {
      for (let retries = 0; ; retries++) {
        signal.throwIfAborted();
        try {
          const result = await request(
            path,
            method,
            body,
            AbortSignal.any([signal, AbortSignal.timeout(30000)]),
            false,
          );
          signal.throwIfAborted();
          return result;
        } catch (error) {
          signal.throwIfAborted();
          if (!(error instanceof GenesysHttpError) || error.status !== 429 || retries >= 3)
            throw error;
          retryAt = Math.max(Date.now() + 1000, error.retryAt ?? Date.now() + 30000);
          const source = path.endsWith('/agentschedules/query')
            ? 'Diensten'
            : path.endsWith('/unavailabletimes/schedules/query')
              ? 'Original'
              : path.endsWith('/unavailabletimes/query')
                ? 'Latest Saved'
                : 'Rooster';
          await pause(retryAt, source + ' · Genesys-verzoeklimiet bereikt');
        }
      }
    });
    let failures = 0;
    async function optional(call: Promise<unknown>) {
      try {
        return await call;
      } catch (error) {
        if (
          signal.aborted ||
          (error instanceof GenesysHttpError && [401, 429].includes(error.status))
        )
          throw error;
        failures++;
        return null;
      }
    }
    try {
      if (list) {
        message.value = 'Roosters ophalen…';
        const items = object(await api.schedules(bu, start.value)).entities;
        if (signal.aborted) return;
        if (!Array.isArray(items)) throw Error();
        const found: ScheduleCandidate[] = [];
        for (const raw of items) {
          if (!isRecord(raw) || !text(raw.id) || typeof raw.published !== 'boolean') continue;
          const c = {
            id: text(raw.id),
            weekId: scheduleWeekId(raw),
            raw,
            name: text(raw.description) || text(raw.name) || text(raw.id),
          };
          if (coversDay(c, start.value) && coversDay(c, end.value)) found.push(c);
        }
        options.value = found.filter((c) => found.filter((x) => x.id === c.id).length === 1);
        message.value = options.value.length
          ? ''
          : 'Geen bruikbare roosters gevonden voor deze week.';
        return;
      }
      const c = candidates.value.find((item) => item.id === selected.value);
      if (!c?.weekId) return;
      const people = Array.from(new Map(agents.value.map((a) => [a.id, a])).values());
      const range = localDayBounds(start.value, end.value);
      message.value = 'Roosterstatus controleren…';
      const meta = object(await api.schedule(bu, c.weekId, c.id));
      if (signal.aborted) return;
      if (
        meta.id !== c.id ||
        meta.published !== c.raw.published ||
        (meta.weekDate && meta.weekDate !== c.weekId)
      ) {
        message.value = 'Roosterstatus of selectie gewijzigd. Haal de roosters opnieuw op.';
        return;
      }
      for (let i = 0; i < people.length; i += batchSize) {
        if (i > 0) await pause(Date.now() + batchPause, 'Volgende groep');
        const group = people.slice(i, i + batchSize);
        const shifts = await optional(
          api.reviewShifts(
            bu,
            c.weekId,
            c.id,
            mu,
            group.map((a) => a.id),
          ),
        );
        for (const person of group) {
          if (signal.aborted) return;
          message.value = 'Controle ' + (rows.value.length + 1) + ' van ' + people.length;
          const latest = await optional(api.unavailable(person.id, range));
          const original = await optional(api.originalUnavailable(bu, person.id, c.id, c.weekId));
          if (signal.aborted) return;
          rows.value.push({
            id: person.id,
            name: person.name || person.id,
            ...reviewAvailability(original, latest, shiftsFor(shifts, person.id, c.id), range),
          });
        }
      }
      message.value =
        people.length +
        ' medewerkers gecontroleerd.' +
        (failures
          ? ' ' + failures + ' aanvragen mislukt. Controleer rechten en onbekende resultaten.'
          : '');
    } catch (e) {
      if (signal.aborted) return;
      if (e instanceof GenesysHttpError && e.status === 429) {
        retryAt = e.retryAt ?? Date.now() + 30000;
        message.value = 'Controle onvolledig. ' + e.message;
      } else
        message.value =
          e instanceof GenesysHttpError && e.status === 403
            ? 'Geen toegang tot dit rooster. Controleer je WFM-rechten.'
            : 'Ophalen mislukt. De controle is onvolledig.';
    } finally {
      if (current === controller) {
        busy.value = false;
        current = undefined;
      }
    }
  }
  return { options, rows, selected, draftOnly, candidates, busy, message, run, cancel, reset };
}
