import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_BODY, SENDS_PER_WINDOW, WINDOW } from '@/server/save-reports';
import { POST } from './route';

const user = vi.hoisted(() => ({ current: null as { id: string; name: string; email: string } | null }));
vi.mock('@/server/current', () => ({ getCurrentUser: async () => user.current }));

const REPORT = { at: '2026-12-16T17:40:00.000Z', form: 'income', ms: 20_000, outcome: 'expired' };
const log = vi.spyOn(console, 'log').mockImplementation(() => {});

let people = 0;

const send = (body: unknown, headers: Record<string, string> = { 'content-type': 'application/json' }) =>
  POST(
    new Request('http://127.0.0.1:3000/api/save-reports', {
      method: 'POST',
      headers,
      body: typeof body === 'string' ? body : JSON.stringify(body),
    }),
  );

beforeEach(() => {
  vi.useFakeTimers();
  log.mockClear();
  people += 1;
  user.current = { id: `persona-${people}`, name: 'Rosa Inventada', email: 'rosa@ejemplo.test' };
});
afterEach(() => {
  vi.useRealTimers();
});

describe('la entrada del registro de guardados (issue 338)', () => {
  it('escribe una línea por cada uno, sin decir de quién es', async () => {
    const answer = await send([REPORT, { ...REPORT, form: 'expense', outcome: 'failed' }]);

    expect(answer.status).toBe(204);
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([
      { event: 'save_report', ...REPORT },
      { event: 'save_report', ...REPORT, form: 'expense', outcome: 'failed' },
    ]);
    expect(log.mock.calls.flat().join()).not.toMatch(/persona|Rosa|rosa@/);
  });

  it('recibe los demás si una pestaña vieja manda uno de un formulario que ya no existe (issue 335)', async () => {
    const answer = await send([{ ...REPORT, form: 'retired-form' }, REPORT]);

    expect(answer.status).toBe(204);
    expect(log.mock.calls.map(([line]) => JSON.parse(line))).toEqual([{ event: 'save_report', ...REPORT }]);
  });

  it('sin sesión no escribe nada', async () => {
    user.current = null;

    expect((await send([REPORT])).status).toBe(401);
    expect(log).not.toHaveBeenCalled();
  });

  it.each([
    ['un dato desconocido', [{ ...REPORT, amount: '100.000' }], 400],
    ['algo que no es JSON', 'Diezmo inventado', 400],
    ['un cuerpo muy grande', `[${' '.repeat(MAX_BODY)}]`, 413],
  ])('rechaza %s y no lo escribe', async (_, body, status) => {
    expect((await send(body)).status).toBe(status);
    expect(log).not.toHaveBeenCalled();
  });

  it('rechaza lo que no viene como JSON, que otra página podría mandar', async () => {
    expect((await send([REPORT], { 'content-type': 'text/plain' })).status).toBe(415);
    expect(log).not.toHaveBeenCalled();
  });

  it('limita los envíos de cada persona, y los vuelve a aceptar después', async () => {
    for (let sent = 0; sent < SENDS_PER_WINDOW; sent += 1) expect((await send([REPORT])).status).toBe(204);

    expect((await send([REPORT])).status).toBe(429);
    expect(log).toHaveBeenCalledTimes(SENDS_PER_WINDOW);

    vi.advanceTimersByTime(WINDOW);
    expect((await send([REPORT])).status).toBe(204);
  });

  it('un envío rechazado también cuenta para el límite', async () => {
    for (let sent = 0; sent < SENDS_PER_WINDOW; sent += 1) await send('basura');

    expect((await send([REPORT])).status).toBe(429);
  });
});
