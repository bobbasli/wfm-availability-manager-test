import { isRecord } from '../helpers/response';
import type { RequestFunction } from '../types/genesys';

export interface AuditService {
  name: string;
  entities: { name: string; actions: string[] }[];
}

function named(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

// Missing optional data cannot establish that a service or action is unsupported.
export function readMapping(data: unknown): AuditService[] {
  const incomplete = new Error('Onvolledige servicemapping.');
  if (!isRecord(data) || !Array.isArray(data.services)) throw incomplete;
  return data.services.map((service: unknown) => {
    if (!isRecord(service) || !named(service.name) || !Array.isArray(service.entities))
      throw incomplete;
    return {
      name: service.name,
      entities: service.entities.map((entity: unknown) => {
        if (
          !isRecord(entity) ||
          !named(entity.name) ||
          !Array.isArray(entity.actions) ||
          !entity.actions.every(named)
        )
          throw incomplete;
        return { name: entity.name, actions: entity.actions };
      }),
    };
  });
}

export async function loadMapping(request: RequestFunction, signal: AbortSignal) {
  return readMapping(
    await request('/api/v2/audits/query/servicemapping', 'GET', undefined, signal),
  );
}
