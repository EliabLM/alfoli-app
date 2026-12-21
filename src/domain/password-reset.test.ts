import { describe, expect, it } from 'vitest';
import {
  isResetLinkUsable,
  PASSWORD_CHANGED,
  planNewPassword,
  passwordChangedMail,
  planResetRequest,
  RESET_LINK_LIFETIME_MS,
  RESET_REQUESTED,
  resetLinkExpiry,
  resetLinkMail,
} from './password-reset';

describe('planResetRequest', () => {
  it('takes the email in lowercase and without spaces', () => {
    expect(planResetRequest('  Ana.Prueba@Ejemplo.TEST ')).toEqual({ ok: true, email: 'ana.prueba@ejemplo.test' });
  });

  it('asks for the email when it is empty', () => {
    expect(planResetRequest('   ')).toEqual({ ok: false, error: 'Escriba su correo.' });
  });

  it('asks to check an email that is not one', () => {
    expect(planResetRequest('ana@ejemplo')).toEqual({
      ok: false,
      error: 'Revise el correo: le falta algo, como la @ o el final (.com, .co).',
    });
  });
});

describe('planNewPassword', () => {
  it('accepts a password of 8 to 128 characters written twice', () => {
    expect(planNewPassword({ next: 'a'.repeat(8), repeated: 'a'.repeat(8) })).toEqual({ ok: true });
    expect(planNewPassword({ next: 'a'.repeat(128), repeated: 'a'.repeat(128) })).toEqual({ ok: true });
  });

  it('rejects a password shorter than 8 or longer than 128 characters', () => {
    expect(planNewPassword({ next: 'a'.repeat(7), repeated: 'a'.repeat(7) })).toEqual({
      ok: false,
      errors: { next: 'La clave nueva debe tener al menos 8 caracteres.' },
    });
    expect(planNewPassword({ next: 'a'.repeat(129), repeated: 'a'.repeat(129) })).toEqual({
      ok: false,
      errors: { next: 'La clave nueva puede tener hasta 128 caracteres.' },
    });
  });

  it('asks for the same password twice', () => {
    expect(planNewPassword({ next: 'clave-nueva-1', repeated: 'clave-nueva-2' })).toEqual({
      ok: false,
      errors: { repeated: 'Las dos claves nuevas no son iguales.' },
    });
  });
});

describe('the reset link', () => {
  const now = new Date('2026-12-20T15:00:00Z');

  it('lasts one hour', () => {
    expect(RESET_LINK_LIFETIME_MS).toBe(60 * 60 * 1000);
    expect(resetLinkExpiry(now)).toEqual(new Date('2026-12-20T16:00:00Z'));
  });

  it('serves until its expiry and not after', () => {
    const link = { expiresAt: resetLinkExpiry(now) };
    expect(isResetLinkUsable(link, new Date('2026-12-20T15:59:59Z'))).toBe(true);
    expect(isResetLinkUsable(link, new Date('2026-12-20T16:00:00Z'))).toBe(false);
  });
});

describe('the messages', () => {
  it('say the same whether the email has an account or not', () => {
    expect(RESET_REQUESTED).toBe('Si ese correo tiene cuenta en Alfolí, le llegará un enlace en unos minutos.');
  });

  it('tell the person on the sign-in that the password changed', () => {
    expect(PASSWORD_CHANGED).toBe('Su clave cambió. Ingrese con la nueva.');
  });
});

describe('resetLinkMail', () => {
  const url = 'https://alfoli.ejemplo.test/clave-nueva/token-de-prueba';

  it('greets by the first name and carries the link, as the spec writes it', () => {
    const mail = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', url });

    expect(mail.to).toBe('ana@ejemplo.test');
    expect(mail.subject).toBe('Ponga una clave nueva en Alfolí');
    expect(mail.text).toBe(
      'Hola, Ana. Alguien pidió cambiar la clave de su cuenta en Alfolí. Si fue usted, abra este enlace en la próxima hora:\n\n' +
        `Poner clave nueva: ${url}\n\n` +
        'Si no lo pidió, ignore este correo: su clave sigue igual.',
    );
    expect(mail.html).toContain(`<a href="${url}">Poner clave nueva</a>`);
    expect(mail.html).toContain('Hola, Ana.');
    expect(mail.html).toContain('Si no lo pidió, ignore este correo: su clave sigue igual.');
  });

  it('escapes the name in the html', () => {
    const mail = resetLinkMail({ to: 'ana@ejemplo.test', name: '<b>Ana</b> Gómez', url });

    expect(mail.html).toContain('Hola, &lt;b&gt;Ana&lt;/b&gt;.');
    expect(mail.html).not.toContain('<b>Ana</b>');
  });
});

describe('passwordChangedMail', () => {
  const at = new Date('2026-12-20T20:05:00Z');
  const contactEmail = 'alfoli@ejemplo.test';

  it('tells the date and the time in Colombia and whom to write to, as the spec writes it', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', at, contactEmail });

    expect(mail.to).toBe('ana@ejemplo.test');
    expect(mail.subject).toBe('Su clave de Alfolí cambió');
    expect(mail.text).toBe(
      'Hola, Ana. La clave de su cuenta en Alfolí cambió el 20 de diciembre de 2026 a las 3:05 p. m. (hora de Colombia) ' +
        'y se cerraron sus sesiones abiertas. Si no fue usted, escriba a alfoli@ejemplo.test.',
    );
    expect(mail.html).toBe(`<p>${mail.text}</p>`);
  });

  it('takes the day of Colombia, not the one of UTC, and says «a la» at one', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at: new Date('2027-01-01T06:00:00Z'), contactEmail });
    const late = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at: new Date('2027-01-01T03:30:00Z'), contactEmail });

    expect(mail.text).toContain('el 1 de enero de 2027 a la 1:00 a. m.');
    expect(late.text).toContain('el 31 de diciembre de 2026 a las 10:30 p. m.');
  });

  it('leaves out the line of the contact when there is none', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at, contactEmail: null });

    expect(mail.text.endsWith('y se cerraron sus sesiones abiertas.')).toBe(true);
    expect(mail.text).not.toContain('Si no fue usted');
    expect(mail.html).not.toContain('Si no fue usted');
  });

  it('escapes the name and the contact in the html', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: '<b>Ana</b>', at, contactEmail: 'a<b>@ejemplo.test' });

    expect(mail.html).toContain('Hola, &lt;b&gt;Ana&lt;/b&gt;.');
    expect(mail.html).toContain('a&lt;b&gt;@ejemplo.test');
  });
});
