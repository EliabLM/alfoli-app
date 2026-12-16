import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_MS, MAX_REPORTS, parseSaveReports } from '@/domain/save-report';
import { ANSWER_LIMIT, NoAnswerError } from './answer-limit';
import { noteSave, REPORTS_KEY, reported, sendReports } from './save-reports';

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

  it('un equipo que estuvo suspendido no invalida lo anotado', () => {
    noteSave('income', NOW.getTime() - MAX_MS * 3, 'expired');

    expect(kept()[0].ms).toBe(MAX_MS);
    expect(parseSaveReports(kept())).not.toBeNull();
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
    noteSave('expense', NOW.getTime() - 300, 'failed');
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

  it('envía los demás aunque quede uno de un formulario que ya no existe (issue 335)', async () => {
    const old = { at: '2026-12-16T17:00:00.000Z', form: 'retired-form', ms: 300, outcome: 'failed' };
    const income = { ...old, form: 'income' };
    localStorage.setItem(REPORTS_KEY, JSON.stringify([old, income]));

    await sendReports();

    expect(server).toHaveBeenCalledExactlyOnceWith('/api/save-reports', expect.objectContaining({ body: JSON.stringify([income]) }));
    expect(localStorage.getItem(REPORTS_KEY)).toBeNull();
  });

  it('lo que otro dejó mal escrito en el equipo se descarta sin enviarlo', async () => {
    localStorage.setItem(REPORTS_KEY, '[{"form":"Marta Inventada"}]');

    await sendReports();

    expect(server).not.toHaveBeenCalled();
    expect(localStorage.getItem(REPORTS_KEY)).toBeNull();
  });
});

describe('un guardado que no pasa por un formulario común (issue 338)', () => {
  it('entrega la respuesta sin anotar nada', async () => {
    expect(await reported('distribution', async () => 'guardado')).toBe('guardado');

    expect(kept()).toEqual([]);
  });

  it('anota el fallo y el vencimiento, y los deja pasar', async () => {
    const lost = new TypeError('Failed to fetch');
    await expect(reported('profile-name', async () => Promise.reject(lost))).rejects.toBe(lost);

    const silent = reported('distribution', () => new Promise(() => {})).catch((error) => error);
    await vi.advanceTimersByTimeAsync(ANSWER_LIMIT);

    expect(await silent).toBeInstanceOf(NoAnswerError);
    expect(kept()).toMatchObject([
      { form: 'profile-name', outcome: 'failed' },
      { form: 'distribution', outcome: 'expired', ms: ANSWER_LIMIT },
    ]);
  });

  it('una redirección no es un fallo', async () => {
    const redirect = Object.assign(new Error('NEXT_REDIRECT'), { digest: 'NEXT_REDIRECT;replace;/login;307;' });

    await expect(reported('profile-name', async () => Promise.reject(redirect))).rejects.toBe(redirect);

    expect(kept()).toEqual([]);
  });
});
