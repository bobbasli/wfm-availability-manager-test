import { onScopeDispose, ref, shallowRef, watch, type WatchSource } from 'vue';
import { loadMapping, type AuditService } from '../services/auditMapping';
import { GenesysHttpError, type RequestFunction } from '../services/genesysApi';

export function useAuditMapping(request: RequestFunction, selection: WatchSource[]) {
  const services = shallowRef<AuditService[]>([]);
  const pending = ref(false);
  const initial = 'Nog niet onderzocht.';
  const message = ref(initial);
  let retryAt = 0;
  let current: AbortController | undefined;
  function reset() {
    current?.abort();
    current = undefined;
    services.value = [];
    pending.value = false;
    message.value = initial;
  }
  watch(selection, reset, { flush: 'sync' });
  onScopeDispose(reset);

  async function inspect() {
    if (pending.value) return;
    if (retryAt > Date.now()) {
      message.value = `Verzoeklimiet bereikt. Wacht nog ${Math.ceil((retryAt - Date.now()) / 1000)} seconden.`;
      return;
    }
    const controller = new AbortController();
    current = controller;
    pending.value = true;
    services.value = [];
    message.value = 'Servicemapping ophalen…';
    const timeout = setTimeout(() => controller.abort(), 15000);
    try {
      const result = await loadMapping(request, controller.signal);
      if (current !== controller) return;
      services.value = result;
      message.value = result.length
        ? 'Beschikbare diensten, entiteiten en acties. Dit bewijst geen registratie per blok.'
        : 'Geen diensten teruggegeven. Registratie blijft onbekend.';
    } catch (error) {
      if (current !== controller) return;
      if (controller.signal.aborted) message.value = 'Time-out bij ophalen van de servicemapping.';
      else if (error instanceof GenesysHttpError && error.status === 403)
        message.value = 'Onvoldoende rechten voor de servicemapping (audits:audit:view).';
      else if (error instanceof GenesysHttpError && error.status === 429) {
        retryAt = error.retryAt ?? 0;
        message.value = error.message;
      } else
        message.value = 'Servicemapping niet beschikbaar door een API-fout of onvolledig antwoord.';
    } finally {
      clearTimeout(timeout);
      if (current === controller) {
        current = undefined;
        pending.value = false;
      }
    }
  }
  return { services, pending, message, inspect };
}
