<script setup lang="ts">
import type { ScheduleDay, TimelineInterval } from '../types/availability';
defineProps<{
  draft: boolean;
  days: ScheduleDay[];
  graphSupported: boolean;
  busy: boolean;
  token: string;
}>();
const emit = defineEmits<{ edit: [slot: TimelineInterval | null] }>();
</script>
<template>
  <div>
    <div class="flex flex-wrap justify-between items-center gap-3">
      <h3 class="font-semibold">
        Weekoverzicht <span class="text-xs text-muted font-normal">{{ days.length }} dagen</span>
      </h3>
      <button
        @click="emit('edit', null)"
        :disabled="!graphSupported || busy || !token"
        class="btn-primary"
      >
        + Tijdvak toevoegen
      </button>
    </div>
    <div class="overflow-x-auto">
      <div class="min-w-[680px]">
        <div class="flex items-end gap-3 mb-2">
          <div class="w-28 shrink-0"></div>
          <div class="flex-1 flex justify-between text-xs text-muted">
            <span v-for="h in [0, 4, 8, 12, 16, 20, 24]" :key="h"
              >{{ String(h).padStart(2, '0') }}:00</span
            >
          </div>
          <div class="w-28 shrink-0"></div>
        </div>
        <div
          v-for="day in days"
          :key="day.date"
          class="flex gap-3 items-center py-2 border-t border-slate-100 dark:border-slate-800"
        >
          <div class="w-28 shrink-0">
            <div class="text-sm font-medium">{{ day.label }}</div>
            <div class="text-xs text-muted">{{ day.date }}</div>
            <div
              class="text-xs"
              :class="
                day.difference === 'Gewijzigd'
                  ? 'font-semibold text-orange-700 dark:text-orange-300'
                  : 'text-muted'
              "
            >
              {{ day.difference === 'Gewijzigd' ? 'Afwijkend' : day.difference }}
            </div>
          </div>
          <div class="flex-1 space-y-1">
            <div
              class="relative h-4 rounded bg-slate-100 dark:bg-slate-800"
              title="Original · alleen lezen"
            >
              <span
                v-for="(slot, i) in day.original"
                :key="i"
                :title="slot.label"
                class="absolute inset-y-0 bg-violet-500 rounded-sm"
                :style="{ left: slot.from / 14.4 + '%', width: (slot.to - slot.from) / 14.4 + '%' }"
              ></span>
            </div>
            <div
              class="relative h-7 rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden"
              title="Unavailable Times: klik op rood om te bewerken"
            >
              <div
                v-for="(slot, i) in day.intervals"
                :key="i"
                class="absolute top-0 bottom-0 bg-rose-500 hover:bg-rose-700 cursor-pointer rounded-sm focus:ring-2 focus:ring-indigo-500"
                role="button"
                tabindex="0"
                @click="emit('edit', slot)"
                @keydown.enter.prevent="emit('edit', slot)"
                @keydown.space.prevent="emit('edit', slot)"
                :style="{
                  left: (slot.from / 1440) * 100 + '%',
                  width: ((slot.to - slot.from) / 1440) * 100 + '%',
                }"
                :title="slot.label"
              ></div>
            </div>
            <div
              class="relative h-5 rounded-md bg-slate-100 dark:bg-slate-800 overflow-hidden"
              :title="draft ? 'Concept · alleen lezen' : 'Gepubliceerd · alleen lezen'"
            >
              <div
                v-for="(shift, i) in day.shifts"
                :key="'s' + i"
                class="absolute inset-y-0 rounded-sm"
                :class="draft ? 'bg-orange-500' : 'bg-emerald-500'"
                :style="{
                  left: (shift.from / 1440) * 100 + '%',
                  width: ((shift.to - shift.from) / 1440) * 100 + '%',
                }"
                :title="shift.label"
              ></div>
              <div
                v-for="(activity, i) in day.activities"
                :key="'a' + i"
                class="absolute inset-y-0 rounded-sm"
                :class="
                  draft
                    ? 'bg-orange-500 border-l border-orange-200'
                    : activity.color
                      ? ''
                      : 'bg-emerald-500'
                "
                :style="{
                  left: (activity.from / 1440) * 100 + '%',
                  width: ((activity.to - activity.from) / 1440) * 100 + '%',
                  ...(!draft && activity.color ? { backgroundColor: activity.color } : {}),
                }"
                :title="activity.label"
                :aria-label="activity.label"
              ></div>
              <span
                v-for="(slot, i) in day.conflicts"
                :key="'c' + i"
                :title="slot.label"
                class="absolute inset-y-0 border border-rose-900"
                :style="{
                  left: slot.from / 14.4 + '%',
                  width: (slot.to - slot.from) / 14.4 + '%',
                  background: 'repeating-linear-gradient(135deg,#881337 0 3px,#ffe4e6 3px 6px)',
                }"
              ></span>
            </div>
          </div>
          <div class="w-28 shrink-0 text-[11px] text-soft text-right">
            <div class="text-violet-700 dark:text-violet-300">
              {{
                day.original === null
                  ? 'Original onbekend'
                  : day.original.map((x) => x.label).join(', ') || 'Original —'
              }}
            </div>
            <div class="text-rose-700 dark:text-rose-300">
              {{ day.intervals.length ? day.intervals.map((x) => x.label).join(', ') : '—' }}
            </div>
            <div
              :class="
                draft
                  ? 'text-orange-700 dark:text-orange-300'
                  : 'text-emerald-700 dark:text-emerald-300'
              "
            >
              {{
                day.shifts.length
                  ? day.shifts.map((x) => x.label).join(', ')
                  : day.conflicts === null
                    ? 'Rooster onbekend'
                    : 'Geen dienst'
              }}
            </div>
            <div v-if="day.conflicts?.length" class="font-bold text-rose-700 dark:text-rose-300">
              {{ day.conflicts.map((x) => x.label).join(', ') }}
            </div>
            <div v-else-if="day.conflicts === null" class="text-muted">Conflict onbekend</div>
          </div>
        </div>
      </div>
    </div>
    <p class="text-xs text-muted">
      Een lege balk betekent niet automatisch dat de medewerker beschikbaar of vrij is. Alleen de
      rode tijdvakken zijn bewerkbaar.
    </p>
  </div>
</template>
