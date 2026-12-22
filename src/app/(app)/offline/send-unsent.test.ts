import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Unsent } from '@/domain/unsent';
import { sendUnsent } from './send-unsent';

const item: Unsent = {
  kind: 'INCOME',
  submissionId: '00000000-0000-4000-8000-000000000001',
  deviceAt: new Date('2026-12-20T14:40:00Z'),
  appVersion: 'build-anterior',
  input: { date: '2026-12-20', concept: 'Ofrenda del culto', amount: '46.000', fundId: 'f-gn', incomeClass: 'OFFERING', accountId: 'a-ef', memberId: '' },
};

const OWNER = 'iglesia-1:persona-1';

const fetched = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();

beforeEach(() => {
  fetched.mockReset();
  vi.stubGlobal('fetch', fetched);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('sending what is Sin enviar goes to a route that does not change with the build (issue 446)', () => {
  it('posts the item and its owner as JSON to /api/sin-enviar with the cookies of the session', async () => {
    fetched.mockResolvedValue(Response.json({ sent: true, entryId: 'e-1' }));

    const answer = await sendUnsent(item, OWNER);

    expect(answer).toEqual({ sent: true, entryId: 'e-1' });
    expect(fetched).toHaveBeenCalledTimes(1);
    const [url, init] = fetched.mock.calls[0];
    expect(url).toBe('/api/sin-enviar');
    expect(init).toMatchObject({ method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' } });
    expect(JSON.parse(init.body as string)).toEqual({ item: { ...item, deviceAt: '2026-12-20T14:40:00.000Z' }, owner: OWNER });
  });

  it('sends only what the server reads, so the planned entry with its amounts in bigint does not break the body', async () => {
    fetched.mockResolvedValue(Response.json({ sent: true, entryId: 'e-1' }));
    const stored = { ...item, entry: { id: item.submissionId, amount: 4_600_000n }, errors: ['Un motivo anterior'] } as unknown as Unsent;

    await sendUnsent(stored, OWNER);

    expect(JSON.parse(fetched.mock.calls[0][1].body as string)).toEqual({ item: { ...item, deviceAt: '2026-12-20T14:40:00.000Z' }, owner: OWNER });
  });

  it('gives back what the service refused, with its reasons', async () => {
    fetched.mockResolvedValue(Response.json({ sent: false, errors: ['La app se actualizó: revise y envíe otra vez.'] }));

    expect(await sendUnsent(item, OWNER)).toEqual({ sent: false, errors: ['La app se actualizó: revise y envíe otra vez.'] });
  });

  it('gives back the change it stepped on with its time as a date, and sends the part of the reconciliation with its copy time (issue 443)', async () => {
    const part: Unsent = {
      kind: 'MEETING',
      submissionId: '00000000-0000-4000-9000-000000000001',
      deviceAt: new Date('2026-12-20T14:50:00Z'),
      appVersion: 'build-1',
      input: { part: 'COUNTED_CASH', amount: '2.158.000', reconciliationId: 'r-1', copyAt: new Date('2026-12-20T13:00:00Z') },
    };
    const overwritten = { part: 'COUNTED_CASH', changedAt: '2026-12-20T15:05:00.000Z', before: '$2.150.000', after: '$2.158.000' };
    fetched.mockResolvedValue(Response.json({ sent: true, entryId: 'r-1', overwritten }));

    const answer = await sendUnsent(part, OWNER);

    expect(answer).toEqual({ sent: true, entryId: 'r-1', overwritten: { ...overwritten, changedAt: new Date('2026-12-20T15:05:00Z') } });
    expect(JSON.parse(fetched.mock.calls[0][1].body as string).item.input.copyAt).toBe('2026-12-20T13:00:00.000Z');
  });

  it.each([401, 403, 413, 429, 500, 502])('fails on %s so that the item stays Sin enviar and is tried again', async (code) => {
    fetched.mockResolvedValue(new Response(null, { status: code }));

    await expect(sendUnsent(item, OWNER)).rejects.toThrow();
  });

  it('fails when the network fails or the answer is not one it knows', async () => {
    fetched.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await expect(sendUnsent(item, OWNER)).rejects.toThrow();

    fetched.mockResolvedValueOnce(new Response('<html></html>', { status: 200 }));
    await expect(sendUnsent(item, OWNER)).rejects.toThrow();

    fetched.mockResolvedValueOnce(Response.json({ hello: 'world' }));
    await expect(sendUnsent(item, OWNER)).rejects.toThrow();
  });
});
