import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_REPORTS, parseSaveReports } from '@/domain/save-report';
import { noteSave, REPORTS_KEY, sendReports } from './save-reports';

const NOW = new Date('2026-12-16T17:40:20.000Z');
const kept = () => JSON.parse(localStorage.getItem(REPORTS_KEY) ?? '[]');
const server = vi.fn<typeof fetch>();
const answer = (status: number) => server.mockResolvedValue(new Response(null, { status }));

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('fetch', server);
  server.mockReset();
  answer(204);
  localStorage.clear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('anotar un guardado que no terminó bien (issue 338)', () => {
  it('guarda en el equipo la hora, el formulario, la duración y cómo terminó', () => {
    noteSave('income', NOW.getTime() - 20_000, 'expired');

    expect(kept()).toEqual([{ at: '2026-12-16T17:40:00.000Z', form: 'income', ms: 20_000, outcome: 'expired' }]);
    expect(parseSaveReports(kept())).not.toBeNull();
    expect(server).not.toHaveBeenCalled();
  });

  it('conserva solo los últimos', () => {
    for (let index = 0; index <= MAX_REPORTS; index += 1) noteSave('income', NOW.getTime() - index, 'failed');

    expect(kept()).toHaveLength(MAX_REPORTS);
    expect(kept()[0].ms).toBe(1);
  });

  it('si el equipo no deja guardar, no pasa nada', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });

    expect(() => noteSave('income', NOW.getTime(), 'failed')).not.toThrow();
  });
});

describe('enviar lo anotado (issue 338)', () => {
  it('lo envía junto y lo suelta', async () => {
    noteSave('income', NOW.getTime() - 20_000, 'expired');
    noteSave('envelope', NOW.getTime() - 300, 'failed');
    const reports = kept();

    await sendReports();

    expect(server).toHaveBeenCalledExactlyOnceWith(
      '/api/save-reports',
      expect.objectContaining({ method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(reports) }),
    );
    expect(kept()).toEqual([]);
  });

  it('sin nada anotado no llama al servidor', async () => {
    await sendReports();

    expect(server).not.toHaveBeenCalled();
  });

  it.each([
    ['no hay red', () => server.mockRejectedValue(new TypeError('Failed to fetch')), 1],
    ['ya se enviaron muchos', () => answer(429), 1],
    ['la sesión terminó', () => answer(401), 1],
    ['el servidor falla', () => answer(500), 1],
    ['el servidor no los entiende', () => answer(400), 0],
  ])('si %s, conserva solo lo que tiene sentido repetir', async (_, prepare, left) => {
    prepare();
    noteSave('income', NOW.getTime(), 'failed');

    await sendReports();

    expect(kept()).toHaveLength(left);
  });

  it('no suelta lo que se anotó mientras enviaba, ni envía dos veces a la vez', async () => {
    let finish: (value: Response) => void = () => {};
    server.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    noteSave('income', NOW.getTime(), 'failed');
    const sending = sendReports();
    noteSave('expense', NOW.getTime(), 'failed');
    await sendReports();

    finish(new Response(null, { status: 204 }));
    await sending;

    expect(server).toHaveBeenCalledTimes(1);
    expect(kept().map((report: { form: string }) => report.form)).toEqual(['expense']);
  });

  it('lo que otro dejó mal escrito en el equipo se descarta sin enviarlo', async () => {
    localStorage.setItem(REPORTS_KEY, '[{"form":"Marta Inventada"}]');

    await sendReports();

    expect(server).not.toHaveBeenCalled();
    expect(localStorage.getItem(REPORTS_KEY)).toBeNull();
  });
});
