import { isRecord } from '../helpers/response';
import type { GenesysApiConfig, RequestFunction } from '../types/genesys';
export type { GenesysApiConfig, RequestFunction } from '../types/genesys';
import { validateRegion } from './regions';
import type { GenesysApiMethod, GenesysEntity } from '../types/genesys';
const readMessage = (response: unknown): string => {
  if (typeof response === 'object' && response !== null) {
    const data = response as Record<string, unknown>;
    if (typeof data.message === 'string') return data.message;
    if (typeof data.error === 'string') return data.error;
  }
  return JSON.stringify(response).slice(0, 250);
};
export class GenesysHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly retryAt?: number,
  ) {
    super(message);
  }
}
export function createGenesysApi(config: GenesysApiConfig) {
  const request: RequestFunction = async (
    path: string,
    method: GenesysApiMethod = 'GET',
    body?: unknown,
    signal?: AbortSignal,
    diagnostic = true,
  ): Promise<unknown> => {
    const region = validateRegion(config.region());
    const token = config.token();
    if (!token) throw new Error('Meld je opnieuw aan bij Genesys Cloud.');
    if (!path.startsWith('/api/v2/') || path.includes('://') || path.includes('\\'))
      throw new Error('Ongeldig Genesys API-pad.');
    const destination = new URL(path, `https://api.${region}`);
    if (
      destination.origin !== `https://api.${region}` ||
      !destination.pathname.startsWith('/api/v2/')
    )
      throw new Error('Ongeldig Genesys API-pad.');
    const response = await fetch(destination.href, {
      method,
      signal,
      headers: {
        Authorization: `Bearer ${token}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    const text = await response.text();
    let data: unknown;
    try {
      data = text ? (JSON.parse(text) as unknown) : {};
    } catch {
      data = { raw: text };
    }
    if (config.token() !== token || config.region() !== region)
      throw new Error('Sessie gewijzigd tijdens ophalen.');
    if (diagnostic && !path.startsWith('/api/v2/audits/'))
      config.onResponse({ status: response.status, method, path, response: data });
    if (response.status === 401 && config.token() === token && config.region() === region)
      config.onUnauthorized();
    if (response.status === 429) {
      const header = response.headers.get('Retry-After')?.trim() ?? '';
      const now = Date.now();
      const until = /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header);
      const seconds = Number.isFinite(until)
        ? Math.max(0, Math.ceil((until - now) / 1000))
        : undefined;
      throw new GenesysHttpError(
        response.status,
        `Genesys-verzoeklimiet bereikt. Probeer opnieuw na ${seconds === undefined ? 'een korte wachttijd' : seconds + ' seconden'}.`,
        seconds === undefined ? undefined : until,
      );
    }
    if (!response.ok)
      throw new GenesysHttpError(
        response.status,
        `${method} ${path}: HTTP ${response.status} – ${readMessage(data)}`,
      );
    if (!data || typeof data !== 'object') throw new Error('Onverwachte Genesys API-response.');
    return data;
  };
  const pages = async (path: string): Promise<GenesysEntity[]> => {
    const entities: GenesysEntity[] = [];
    const region = validateRegion(config.region());
    const token = config.token();
    for (let page = 1; page <= 50; page += 1) {
      if (region !== config.region() || token !== config.token())
        throw new Error('Sessie gewijzigd tijdens ophalen.');
      const url = new URL(path, `https://api.${region}`);
      url.searchParams.set('pageSize', '100');
      url.searchParams.set('pageNumber', String(page));
      const data = await request(url.pathname + url.search);
      if (!isRecord(data)) throw new Error('Onverwachte pagineringresponse van Genesys Cloud.');
      const items = data.entities ?? data.results ?? data.items;
      if (!Array.isArray(items) || !items.every(isEntity))
        throw new Error('Onverwachte pagineringresponse van Genesys Cloud.');
      const count = data.pageCount;
      if (
        count !== undefined &&
        (typeof count !== 'number' ||
          !Number.isInteger(count) ||
          count < 0 ||
          (count < page && !(count === 0 && page === 1 && items.length === 0)))
      )
        throw new Error('Ongeldig pagina-aantal van Genesys Cloud.');
      entities.push(...items);
      if (count !== undefined ? page >= count : items.length < 100) return entities;
    }
    throw new Error('Pagineringlimiet bereikt; resultaten zijn onvolledig.');
  };
  return { request, pages };
}

const isEntity = (value: unknown): value is GenesysEntity =>
  isRecord(value) && typeof value.id === 'string' && value.id.length > 0;

export async function exchangeOAuthCode(region: string, body: URLSearchParams): Promise<string> {
  const response = await fetch(`https://login.${validateRegion(region)}/oauth/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  const data: unknown = await response.json();
  if (!response.ok) throw new Error(`OAuth-tokenuitwisseling mislukt (HTTP ${response.status}).`);
  if (
    !isRecord(data) ||
    typeof data.access_token !== 'string' ||
    !data.access_token ||
    data.token_type?.toString().toLowerCase() !== 'bearer'
  )
    throw new Error('Ongeldige OAuth-tokenresponse.');
  return data.access_token;
}
