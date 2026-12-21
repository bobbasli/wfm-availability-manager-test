<script setup lang="ts">
import WeekNavigation from '../components/WeekNavigation.vue';
import UnavailableComparison from '../components/UnavailableComparison.vue';
import ScheduleHistory from '../components/ScheduleHistory.vue';
import WeekTimeline from '../components/WeekTimeline.vue';
import type { AvailabilityManager } from '../composables/useAvailabilityManager';
const props = defineProps<{ manager: AvailabilityManager }>();
const {
  activityCodeError,
  scheduleData,
  scheduleError,
  scheduleBusy,
  scheduleHistory,
  scheduleRows,
  loadSchedule,
  discoverSchedules,
  scheduleCandidates,
  selectedSchedule,
  scheduleDiagnostics,
  scheduleState,
  agentId,
  start,
  end,
  lastResponse,
  graphSupported,
  openEditor,
  busy,
  token,
  loadUnavailable,
  capacityWeek,
  weekError,
  moveWeek,
  calendarBusy,
  isDraft,
  comparisonSchedule,
  originalBusy,
  originalError,
  originalAvailability,
  availabilityComparison,
  originalData,
} = props.manager;
</script>
<template>
  <section class="panel p-5 space-y-4">
    <div class="flex flex-wrap justify-between items-center gap-3">
      <div>
        <h2 class="text-lg font-semibold">Beschikbaarheid &amp; rooster</h2>
        <p class="text-sm text-muted">
          Eén tijdlijn per dag · alleen rode tijdvakken zijn bewerkbaar
        </p>
      </div>
      <div class="flex flex-wrap gap-2">
        <button @click="loadUnavailable" :disabled="!agentId || busy" class="btn-primary">
          Beschikbaarheid verversen</button
        ><button
          @click="discoverSchedules(selectedSchedule)"
          :disabled="!agentId || scheduleBusy"
          class="btn-secondary"
        >
          Rooster zoeken
        </button>
      </div>
    </div>
    <WeekNavigation v-model="capacityWeek" :error="weekError" @move="moveWeek" />
    <p class="text-sm text-soft">
      {{ start.split('-').reverse().join('-') }} t/m {{ end.split('-').reverse().join('-') }}
    </p>
    <p v-if="calendarBusy" role="status" aria-live="polite" class="text-sm text-soft">
      Beschikbaarheid en rooster ophalen…
    </p>
    <div class="flex flex-wrap gap-4 text-xs">
      <span><i class="inline-block h-3 w-3 rounded bg-violet-500"></i> Original</span>
      <span><i class="inline-block h-3 w-3 rounded bg-rose-500"></i> Latest Saved · bewerken</span>
      <span
        ><i
          class="inline-block h-3 w-3 rounded"
          :class="isDraft ? 'bg-orange-500' : 'bg-emerald-500'"
        ></i>
        {{ isDraft ? 'Concept · ongepubliceerd' : 'Gepubliceerde dienst' }} · alleen lezen</span
      >
      <span>Gearceerd · conflict met dienst, inclusief pauzes</span>
    </div>
    <div class="surface-muted rounded-lg p-3 space-y-2">
      <div class="flex flex-wrap items-center gap-3">
        <label class="text-sm font-medium min-w-0 max-w-full"
          >Rooster voor kalender en vergelijking
          <select
            v-model="selectedSchedule"
            @change="loadSchedule"
            :disabled="scheduleBusy || !scheduleCandidates.length"
            class="input mt-1"
          >
            <option value="">Selecteer rooster</option>
            <option v-for="x in scheduleCandidates" :key="x.id" :value="x.id">
              {{ x.raw.published === false ? 'Concept' : 'Gepubliceerd' }} · {{ x.name }} ·
              {{ x.weekId || 'week onbekend' }}
            </option>
          </select></label
        ><span class="text-xs text-soft">{{ scheduleBusy ? 'Ophalen…' : scheduleState }}</span>
      </div>
      <p v-if="activityCodeError" class="text-xs text-amber-800 dark:text-amber-300">
        {{ activityCodeError }} · Roosterdiensten blijven zichtbaar.
      </p>
      <p v-if="scheduleError" class="text-sm text-amber-800 dark:text-amber-300" role="alert">
        {{ scheduleError }}
      </p>
    </div>
    <p
      v-if="isDraft"
      class="rounded-lg bg-orange-100 text-orange-950 dark:bg-orange-950 dark:text-orange-200 p-3 text-sm font-semibold"
    >
      Conceptrooster · nog niet gepubliceerd
    </p>
    <p v-if="!lastResponse" class="surface-muted rounded-lg p-4 text-muted text-sm">
      Selecteer een medewerker; de tijdvakken worden automatisch opgehaald.
    </p>
    <div
      v-else-if="!graphSupported"
      class="border border-amber-200 bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-200 rounded-lg p-4 text-sm"
    >
      De Unavailable Times konden niet betrouwbaar worden geïnterpreteerd. Zie API-diagnose
      onderaan.
    </div>
    <WeekTimeline
      :draft="isDraft"
      :days="scheduleRows"
      :graph-supported="graphSupported"
      :busy="busy"
      :token="token"
      @edit="openEditor"
    />
    <ScheduleHistory v-if="selectedSchedule" :history="scheduleHistory" />
    <UnavailableComparison
      v-model="comparisonSchedule"
      :days="availabilityComparison"
      :busy="originalBusy"
      :error="originalError"
      :reason="originalAvailability.reason"
    />
    <details class="text-sm">
      <summary class="cursor-pointer font-semibold">Rooster API-diagnose</summary>
      <pre class="mt-2 surface-muted p-3 rounded text-xs whitespace-pre-wrap break-all">{{
        JSON.stringify(
          {
            candidates: scheduleCandidates,
            diagnostics: scheduleDiagnostics,
            response: scheduleData,
            originalResponse: originalData,
          },
          null,
          2,
        )
      }}</pre>
    </details>
  </section>
</template>
