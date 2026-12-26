import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type { Mail } from '@/domain/password-reset';
import { MailNotConfiguredError, MailSendError, mailerFrom } from './mailer';

const url = 'https://alfoli.ejemplo.test/clave-nueva/token-secreto-de-prueba';

const mail: Mail = {
  to: 'ana@ejemplo.test',
  subject: 'Ponga una clave nueva en Alfolí',
  text: `Hola, Ana. Poner clave nueva: ${url}`,
  html: `<p><a href="${url}">Poner clave nueva</a></p>`,
};

const answer = (status: number) => new Response(JSON.stringify({ id: 'correo-1' }), { status });

function deps(status = 200) {
  return { fetch: vi.fn(async () => answer(status)), write: vi.fn<(line: string) => void>() };
}

describe('mailerFrom with the Resend key', () => {
  const env = { NODE_ENV: 'production', RESEND_API_KEY: 're_prueba', ALFOLI_MAIL_FROM: 'Alfolí <no-responder@ejemplo.test>' };

  it('sends the mail to the Resend API from the configured sender and writes nothing', async () => {
    const used = deps();

    await mailerFrom(env, used).send(mail);

    expect(used.fetch).toHaveBeenCalledOnce();
    const [address, request] = used.fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe('https://api.resend.com/emails');
    expect(request.method).toBe('POST');
    expect(new Headers(request.headers).get('authorization')).toBe('Bearer re_prueba');
    expect(JSON.parse(String(request.body))).toEqual({
      from: 'Alfolí <no-responder@ejemplo.test>',
      to: ['ana@ejemplo.test'],
      subject: mail.subject,
      text: mail.text,
      html: mail.html,
    });
    expect(used.write).not.toHaveBeenCalled();
  });

  it('fails when Resend refuses it, without the link in the error', async () => {
    const used = deps(422);

    const sending = mailerFrom(env, used).send(mail);

    await expect(sending).rejects.toBeInstanceOf(MailSendError);
    await expect(sending).rejects.not.toThrow(/token-secreto/);
  });

  it('fails clearly when the sender is missing', async () => {
    const used = deps();

    await expect(mailerFrom({ ...env, ALFOLI_MAIL_FROM: '' }, used).send(mail)).rejects.toThrow(/ALFOLI_MAIL_FROM/);
    expect(used.fetch).not.toHaveBeenCalled();
  });
});

describe('mailerFrom without the Resend key', () => {
  it('writes the mail in the server log in development and does not call Resend', async () => {
    const used = deps();

    await mailerFrom({ NODE_ENV: 'development' }, used).send(mail);

    expect(used.fetch).not.toHaveBeenCalled();
    expect(used.write).toHaveBeenCalledOnce();
    const line = used.write.mock.calls[0][0];
    expect(line).toMatch(/^mail_outbox /);
    expect(JSON.parse(line.replace(/^mail_outbox /, ''))).toEqual({ to: mail.to, subject: mail.subject, text: mail.text, html: mail.html });
  });

  it('writes the mail in the log and in the file of ALFOLI_MAIL_LOG on a production build for the tests', async () => {
    const used = deps();
    const file = join(mkdtempSync(join(tmpdir(), 'alfoli-mail-')), 'mail.log');

    const mailer = mailerFrom({ NODE_ENV: 'production', ALFOLI_MAIL_LOG: file }, used);
    await mailer.send(mail);
    await mailer.send({ ...mail, to: 'beto@ejemplo.test' });

    expect(used.fetch).not.toHaveBeenCalled();
    expect(used.write).toHaveBeenCalledTimes(2);
    const lines = readFileSync(file, 'utf8').trim().split('\n');
    expect(lines.map((line) => JSON.parse(line.replace(/^mail_outbox /, '')).to)).toEqual(['ana@ejemplo.test', 'beto@ejemplo.test']);
  });

  it('fails clearly in production and never writes the link', async () => {
    const used = deps();

    const sending = mailerFrom({ NODE_ENV: 'production' }, used).send(mail);

    await expect(sending).rejects.toBeInstanceOf(MailNotConfiguredError);
    await expect(sending).rejects.toThrow(/RESEND_API_KEY/);
    await expect(sending).rejects.not.toThrow(/token-secreto/);
    expect(used.write).not.toHaveBeenCalled();
    expect(used.fetch).not.toHaveBeenCalled();
  });
});
