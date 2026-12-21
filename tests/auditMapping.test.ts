import { effectScope, ref } from 'vue';
import { afterEach, expect, it, vi } from 'vitest';
import { useAuditMapping } from '../src/composables/useAuditMapping';
import { createGenesysApi } from '../src/services/genesysApi';
import { readMapping } from '../src/services/auditMapping';

const services = [
  { name: 'Testdienst', entities: [{ name: 'Testobject', actions: ['Testactie'] }] },
];
function setup() {
  const fetch = vi.fn();
  vi.stubGlobal('fetch', fetch);
  const onResponse = vi.fn();
  const client = createGenesysApi({
    token: () => 'synthetic',
    region: () => 'mypurecloud.de',
    onResponse,
    onUnauthorized: vi.fn(),
  });
  const selection = [ref('agent'), ref('blok'), ref('sessie')];
  const scope = effectScope();
  const mapping = scope.run(() => useAuditMapping(client.request, selection))!;
  return { mapping, selection, fetch, onResponse, scope };
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('haalt uitsluitend op verzoek de mapping op, zonder ID, body of ruwe diagnose', async () => {
  const { mapping, fetch, onResponse } = setup();
  expect(fetch).not.toHaveBeenCalled();
  fetch.mockResolvedValue(Response.json({ services, context: 'weglaten' }));
  await Promise.all([mapping.inspect(), mapping.inspect()]);
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe(
    'https://api.mypurecloud.de/api/v2/audits/query/servicemapping',
  );
  expect(fetch.mock.calls[0][1].method).toBe('GET');
  expect(fetch.mock.calls[0][1].body).toBeUndefined();
  expect(mapping.services.value).toEqual(services);
  expect(onResponse).not.toHaveBeenCalled();
});
it.each([
  {},
  { services: [{}] },
  { services: [{ name: 'X', entities: [{ name: 'Y', actions: [null] }] }] },
])('weigert onvolledige mapping %j', (data) => {
  expect(() => readMapping(data)).toThrow();
});
it.each([403, 500, 200])('houdt antwoord %i lokaal en toont geen foutpayload', async (status) => {
  const { mapping, fetch, onResponse } = setup();
  fetch.mockResolvedValue(
    Response.json(status === 200 ? { services: [] } : { message: 'verborgen' }, { status }),
  );
  await mapping.inspect();
  expect(mapping.message.value).toContain(
    status === 403 ? 'audits:audit:view' : status === 500 ? 'API-fout' : 'onbekend',
  );
  expect(mapping.message.value).not.toContain('verborgen');
  expect(onResponse).not.toHaveBeenCalled();
});
it.each([0, 1, 2])('annuleert bij selectiewissel %i en negeert late antwoorden', async (index) => {
  const { mapping, fetch, selection } = setup();
  let resolve!: (response: Response) => void;
  fetch.mockReturnValueOnce(
    new Promise<Response>((done) => {
      resolve = done;
    }),
  );
  const old = mapping.inspect();
  selection[index].value = 'nieuw';
  expect(fetch.mock.calls[0][1].signal.aborted).toBe(true);
  fetch.mockResolvedValueOnce(Response.json({ services: [] }));
  await mapping.inspect();
  resolve(Response.json({ services }));
  await old;
  expect(mapping.services.value).toEqual([]);
  expect(mapping.message.value).toContain('onbekend');
});
it('respecteert Retry-After zonder automatische herhaling', async () => {
  vi.useFakeTimers();
  const { mapping, fetch } = setup();
  fetch
    .mockResolvedValueOnce(new Response('', { status: 429, headers: { 'Retry-After': '12' } }))
    .mockResolvedValueOnce(Response.json({ services }));
  await mapping.inspect();
  await mapping.inspect();
  expect(fetch).toHaveBeenCalledOnce();
  vi.advanceTimersByTime(12000);
  await mapping.inspect();
  expect(mapping.services.value).toEqual(services);
});
it('begrenst de wachttijd', async () => {
  vi.useFakeTimers();
  const { mapping, fetch } = setup();
  fetch.mockImplementation(
    (_url, { signal }: RequestInit) =>
      new Promise((_resolve, reject) =>
        signal?.addEventListener('abort', () => reject(new Error())),
      ),
  );
  const pending = mapping.inspect();
  await vi.advanceTimersByTimeAsync(15000);
  await pending;
  expect(mapping.pending.value).toBe(false);
  expect(mapping.message.value).toContain('Time-out');
});

// These are generic AuditLogMessage shapes, not a proposed WFM mapping.
// Even plausible-looking events must never be accepted as a service catalogue.
const first = {
  eventDate: '2026-03-29T00:50:00Z',
  status: 'SUCCESS',
  entity: { id: 'a' },
  user: { id: 'u' },
  action: 'synthetic-add',
};
const later = { ...first, eventDate: '2026-03-29T01:10:00Z', action: 'synthetic-edit' };
it.each([
  ['aanmaak', [first]],
  ['meerdere bewerkingen', [later, { ...later, eventDate: '2026-03-30T01:00:00Z' }]],
  ['ander blok', [{ ...later, entity: { id: 'b' } }]],
  ['andere gebruiker', [{ ...later, user: { id: 'v' } }]],
  [
    'bulk',
    [
      {
        ...later,
        entityChanges: [
          { entityId: 'a', oldValues: ['x'], newValues: ['x'] },
          { entityId: 'b', oldValues: ['x'], newValues: ['y'] },
        ],
      },
    ],
  ],
  ['alleen wijziging', [later]],
  ['lege periode', []],
  ['mislukt', [{ ...later, status: 'FAILURE' }]],
  [
    'systeem en client',
    [{ level: 'SYSTEM', client: { id: 'c' }, eventDate: first.eventDate }, later],
  ],
  ['omgekeerde volgorde', [later, first]],
])(
  'weigert een auditresultaat als mapping (%s), met en zonder vervolgpagina',
  (_scenario, entities) => {
    for (const page of [{ entities }, { entities, cursor: 'next' }])
      expect(() => readMapping(page)).toThrow();
  },
);
