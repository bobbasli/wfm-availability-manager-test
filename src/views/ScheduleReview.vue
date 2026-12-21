<script setup lang="ts">
import { computed, ref } from 'vue';
import type { AvailabilityManager } from '../composables/useAvailabilityManager';
import { intervalHours, type Interval } from '../domain/capacity';
import { reviewPeriods } from '../helpers/scheduleReview';
import { duration } from '../helpers/editorComparison';
const props = defineProps<{ manager: AvailabilityManager }>();
const { agents, managementUnit, capacityWeek, moveWeek, weekError, review } = props.manager;
const { rows, selected, draftOnly, candidates, busy, message, run, cancel, options } = review;
const differences = ref(false),
  conflicts = ref(false),
  unknown = ref(false);
const visible = computed(() =>
  rows.value.filter(
    (r) =>
      (!differences.value || r.changed) &&
      (!conflicts.value || r.overlap?.length) &&
      (!unknown.value || r.changed === null || r.overlap === null),
  ),
);
const total = (list: Interval[]) => duration(Math.round(intervalHours(list) * 60));
</script>
<template>
  <section class="panel p-4 sm:p-6 space-y-4">
    <div>
      <h2 class="text-lg font-semibold">Roostercontrole</h2>
      <p class="text-soft text-sm">
        Controleer de hele Management Unit voor één week. De medewerkerselectie hierboven heeft geen
        invloed.
      </p>
    </div>
    <div class="flex flex-wrap gap-3 items-end">
      <button class="btn-secondary" @click="moveWeek(-1)">Vorige week</button>
      <label class="text-sm"
        >Week van<input type="date" v-model="capacityWeek" class="input mt-1"
      /></label>
      <button class="btn-secondary" @click="moveWeek(1)">Volgende week</button>
      <button
        class="btn-secondary"
        :disabled="busy || !managementUnit || !!weekError || !agents.length"
        @click="run(true)"
      >
        Roosters ophalen
      </button>
      <label class="text-sm py-2"
        ><input type="checkbox" v-model="draftOnly" :disabled="busy" /> Alleen ongepubliceerd</label
      >
    </div>
    <p v-if="weekError || !agents.length" class="text-sm">
      {{ weekError || 'Selecteer een Business Unit en een Management Unit met medewerkers.' }}
    </p>
    <div class="flex flex-wrap gap-3 items-end">
      <label class="flex-1 min-w-0 text-sm"
        >Rooster<select
          class="input mt-1"
          v-model="selected"
          :disabled="busy || !candidates.length"
        >
          <option value="">Kies een rooster</option>
          <option v-for="c in candidates" :key="c.id" :value="c.id">
            {{ c.name }} · {{ c.raw.published ? 'Gepubliceerd' : 'Concept' }} · {{ c.weekId }}
          </option>
        </select></label
      >
      <button v-if="busy" class="btn-secondary" @click="cancel">Stoppen</button>
      <button
        v-else
        class="btn-primary"
        :disabled="!selected || !agents.length || !!weekError"
        @click="run(false)"
      >
        Controleer {{ agents.length }} medewerkers
      </button>
    </div>
    <div v-if="busy && selected" class="space-y-1 text-sm">
      {{ rows.length }} van {{ agents.length }} medewerkers gecontroleerd
      <progress
        class="w-full accent-indigo-600"
        aria-label="Voortgang roostercontrole"
        :max="agents.length"
        :value="rows.length"
      ></progress>
    </div>
    <p role="status" class="text-sm">
      {{
        !busy && draftOnly && !candidates.length && options.length
          ? 'Geen conceptroosters gevonden.'
          : message
      }}
    </p>
    <p class="text-xs text-soft">
      Afwijking vergelijkt Original met Latest Saved. Een conflict is overlap van actuele
      onbeschikbaarheid met de volledige dienst, inclusief pauzes. Dat kan ook bij gelijke
      beschikbaarheid. Tijden in Europe/Amsterdam.
    </p>
    <template v-if="rows.length">
      <div class="grid gap-2 sm:grid-cols-3">
        <div class="card p-3">
          Afwijkingen <strong>{{ rows.filter((r) => r.changed).length }}</strong>
        </div>
        <div class="card p-3 text-rose-700 dark:text-rose-300">
          Conflicten <strong>{{ rows.filter((r) => r.overlap?.length).length }}</strong>
        </div>
        <div class="card p-3">
          Onvolledig
          <strong>{{ rows.filter((r) => r.changed === null || r.overlap === null).length }}</strong>
        </div>
      </div>
      <div class="flex flex-wrap gap-4 text-sm">
        <label><input type="checkbox" v-model="differences" /> Alleen afwijkingen</label>
        <label><input type="checkbox" v-model="conflicts" /> Alleen conflicten</label>
        <label><input type="checkbox" v-model="unknown" /> Alleen onvolledig</label>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-sm text-left">
          <caption class="text-left text-muted pb-2">
            {{
              visible.length
            }}
            van
            {{
              rows.length
            }}
            resultaten
          </caption>
          <thead class="surface-muted">
            <tr>
              <th class="p-3">Medewerker</th>
              <th class="p-3">Afwijking in onbeschikbaarheid</th>
              <th class="p-3">Conflict met dienst</th>
            </tr>
          </thead>
          <tbody>
            <tr
              v-for="r in visible"
              :key="r.id"
              class="border-t border-slate-200 dark:border-slate-700 align-top"
            >
              <th scope="row" class="p-3">
                <button
                  class="underline text-left text-indigo-700 dark:text-indigo-300"
                  @click="manager.openReviewCalendar(r.id)"
                >
                  {{ r.name }}
                </button>
              </th>
              <td class="p-3">
                <span v-if="r.changed === null" class="text-muted"
                  >Niet vastgesteld · {{ r.reason }}</span
                >
                <span v-else-if="!r.changed" class="text-emerald-700 dark:text-emerald-300"
                  >Geen afwijking</span
                >
                <details v-else-if="r.added && r.removed">
                  <summary class="cursor-pointer font-semibold text-amber-800 dark:text-amber-300">
                    +{{ total(r.added) }} / −{{ total(r.removed) }}
                  </summary>
                  <p v-if="r.added.length">Toegevoegd · {{ reviewPeriods(r.added) }}</p>
                  <p v-if="r.removed.length">Verdwenen · {{ reviewPeriods(r.removed) }}</p>
                </details>
              </td>
              <td class="p-3">
                <span v-if="!r.overlap" class="text-muted">Onbekend</span
                ><span v-else-if="!r.overlap.length">Nee</span>
                <details v-else>
                  <summary class="cursor-pointer text-rose-700 dark:text-rose-300 font-semibold">
                    Ja · {{ total(r.overlap) }}
                  </summary>
                  {{ reviewPeriods(r.overlap) }}
                </details>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </template>
  </section>
</template>
