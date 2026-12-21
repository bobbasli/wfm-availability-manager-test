<script setup lang="ts">
import { computed } from 'vue';
import type { AvailabilityManager } from '../composables/useAvailabilityManager';
import { coversDay, dayDifference, duration } from '../helpers/editorComparison';
import { readScheduleHistory } from '../domain/history';
import { isPublished } from '../domain/time';
import ScheduleHistory from './ScheduleHistory.vue';
import AvailabilityHistory from './AvailabilityHistory.vue';

const props = defineProps<{ manager: AvailabilityManager }>();
const {
  agents,
  agentId,
  editor,
  editorDate,
  comparisonCandidates,
  comparisonSchedule,
  selectedSchedule,
  scheduleHistory,
  originalBusy,
  originalError,
  originalAvailability,
  lastResponse,
  start,
  end,
  scheduleBusy,
  scheduleError,
} = props.manager;
const employee = computed(
  () => agents.value.find((a) => a.id === agentId.value)?.name || agentId.value,
);
const candidate = computed(() => {
  const matches = comparisonCandidates.value.filter((c) => c.id === comparisonSchedule.value);
  return matches.length === 1 ? matches[0] : undefined;
});
const history = computed(() => {
  const c = candidate.value;
  const listed = readScheduleHistory(c?.raw, null, agentId.value, c?.id ?? '');
  if (!c || selectedSchedule.value !== c.id) return listed;
  const loaded = scheduleHistory.value;
  return loaded.createdAt || loaded.modifiedAt || loaded.agentModifiedAt ? loaded : listed;
});
const publication = computed(() => {
  const raw = candidate.value?.raw;
  return raw && isPublished(raw)
    ? 'Gepubliceerd'
    : raw?.published === false
      ? 'Ongepubliceerd'
      : 'Publicatiestatus onbekend';
});
const day = computed(() => {
  const date = editorDate.value,
    c = candidate.value;
  if (!editor.value || !c || date < start.value || date > end.value || !agentId.value) return null;
  try {
    if (!coversDay(c, date)) return null;
    return dayDifference(date, originalAvailability.value, lastResponse.value, editor.value);
  } catch {
    return null;
  }
});
const reason = computed(() => {
  if (originalBusy.value || (!candidate.value && scheduleBusy.value))
    return 'Roostergegevens ophalen…';
  if (!candidate.value)
    return scheduleError.value
      ? 'Roosters ophalen mislukt.'
      : 'Kies een vergelijkingsrooster in de kalender.';
  if (originalError.value)
    return 'Original ophalen mislukt. Controleer de roosterselectie en je rechten.';
  if (originalAvailability.value.considered === null) return 'Original is niet beschikbaar.';
  return originalAvailability.value.reason || 'Geen betrouwbare vergelijking voor deze datum.';
});
const colors: Record<string, string> = {
  'Gelijk aan Original': 'text-emerald-700 dark:text-emerald-300',
  'Afwijkend van Original': 'text-orange-700 dark:text-orange-300',
  'Alleen in Latest Saved': 'text-blue-700 dark:text-blue-300',
  'Alleen in Original': 'text-rose-700 dark:text-rose-300',
};
</script>
<template>
  <section
    class="space-y-3 text-sm break-words"
    aria-label="Beschikbaarheid ten opzichte van het rooster"
  >
    <div class="surface-muted rounded-xl p-3 sm:p-4 space-y-3">
      <div class="flex flex-wrap justify-between gap-1">
        <h3 class="font-semibold">
          {{ employee }} · {{ editorDate.split('-').reverse().join('-') }}
        </h3>
        <strong :class="day ? colors[day.status] : 'text-muted'">{{
          day?.status ??
          (originalAvailability.considered === false ? 'Niet gebruikt' : 'Niet vastgesteld')
        }}</strong>
      </div>
      <p v-if="candidate" class="text-soft">{{ candidate.name }} · {{ publication }}</p>
      <p v-if="!day" role="status">{{ reason }}</p>
      <template v-else>
        <div
          class="grid grid-cols-[6rem_minmax(0,1fr)] items-center gap-x-1 sm:gap-x-3 gap-y-2 text-xs tabular-nums"
        >
          <span class="text-muted">Amsterdam</span>
          <div aria-hidden="true" class="relative h-4 mx-3 text-[10px] sm:text-xs">
            <span
              v-for="tick in day.ticks"
              :key="tick.label"
              class="absolute -translate-x-1/2 text-muted max-[360px]:even:hidden"
              :style="{ left: tick.left }"
              >{{ tick.label }}</span
            >
          </div>
          <template v-for="(row, i) in day.rows" :key="row.name">
            <div>
              <span class="inline-block w-2 h-2 rounded-full mr-1" :class="row.color"></span
              >{{ row.name }}
              <div class="font-semibold">{{ duration(row.minutes) }}</div>
            </div>
            <div class="mx-3">
              <div aria-hidden="true" class="relative h-3 rounded bg-slate-200 dark:bg-slate-700">
                <span
                  v-for="tick in day.ticks"
                  :key="tick.label"
                  :style="{ left: tick.left }"
                  class="absolute inset-y-0 border-l border-slate-400"
                ></span>
                <span
                  v-for="(bar, j) in row.bars"
                  :key="j"
                  class="absolute inset-y-0 rounded-sm min-w-px"
                  :class="row.color"
                  :style="bar.style"
                ></span>
                <span
                  v-if="i === 1 && day.selected.length"
                  class="absolute -inset-y-0.5 border-2 border-slate-950 dark:border-white rounded min-w-px"
                  :style="day.selected[0].style"
                ></span>
              </div>
              <div class="mt-1">
                {{ row.bars.map((b) => b.label).join(', ') || 'Geen perioden' }}
              </div>
            </div>
          </template>
        </div>
        <p v-if="day.selected.length" class="text-xs">
          Omlijnd · geselecteerd blok {{ day.selected[0].label }}
          <strong v-if="day.onlyLatest" class="text-blue-700 dark:text-blue-300">
            · Alleen in Latest Saved</strong
          >
        </p>
        <p class="font-semibold">
          Netto dagverschil · {{ duration(Math.abs(day.net)) }}
          {{ day.net > 0 ? 'meer onbeschikbaar' : day.net < 0 ? 'minder onbeschikbaar' : '' }}
        </p>
      </template>
      <p class="text-xs text-soft">
        Original toont de onbeschikbaarheid die bij de roostergeneratie is gebruikt. Latest Saved
        toont de momenteel opgeslagen onbeschikbaarheid. Een verschil geeft niet aan wanneer of door
        wie de wijziging is uitgevoerd. We vergelijken alle perioden per dag omdat Original geen
        blok-ID bevat.
      </p>
    </div>
    <details>
      <summary class="cursor-pointer font-semibold">
        Roosterhistorie en historie van dit tijdvak
      </summary>
      <div class="mt-2 space-y-2">
        <ScheduleHistory :history="history" />
        <AvailabilityHistory :block="editor" :schedule="history" />
      </div>
    </details>
  </section>
</template>
