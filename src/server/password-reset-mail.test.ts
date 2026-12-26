import { describe, expect, it } from 'vitest';
import { passwordChangedMail, resetLinkMail } from './password-reset-mail';

const hostile = '<b>Ana</b> "Co" & Gómez';

describe('resetLinkMail', () => {
  const url = 'https://alfoli.ejemplo.test/clave-nueva/token-de-prueba';

  it('keeps the approved plain text', () => {
    const mail = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', url });

    expect(mail.to).toBe('ana@ejemplo.test');
    expect(mail.subject).toBe('Ponga una clave nueva en Alfolí');
    expect(mail.text).toBe(
      'Hola, Ana. Alguien pidió cambiar la clave de su cuenta en Alfolí. Si fue usted, abra este enlace en la próxima hora:\n\n' +
        `Poner clave nueva: ${url}\n\n` +
        'Si no lo pidió, ignore este correo: su clave sigue igual.',
    );
  });

  it('says the same in the html, with the subject as title and heading', () => {
    const { html } = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', url });

    expect(html).toContain('<title>Ponga una clave nueva en Alfolí</title>');
    expect(html).toContain('>Ponga una clave nueva en Alfolí</h1>');
    expect(html).toContain('Hola, Ana. Alguien pidió cambiar la clave de su cuenta en Alfolí. Si fue usted, abra este enlace en la próxima hora:');
    expect(html).toContain('Si no lo pidió, ignore este correo: su clave sigue igual.');
  });

  it('has the button and, below it, the written link', () => {
    const { html } = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana', url });

    expect(html).toContain(`<a href="${url}"`);
    expect(html).toContain('>Poner clave nueva</a>');
    expect(html).toContain('Si el botón no abre, copie este enlace en su navegador:');
    expect(html).toContain(`>${url}</a>`);
    expect(html.indexOf('Poner clave nueva</a>')).toBeLessThan(html.indexOf('Si el botón no abre'));
    expect(html.indexOf('Si el botón no abre')).toBeLessThan(html.lastIndexOf(`>${url}</a>`));
  });

  it('does not put the written label in the plain text', () => {
    const { text } = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana', url });

    expect(text).not.toContain('Si el botón no abre');
  });

  it('escapes the name in the html and leaves it as is in the text', () => {
    const mail = resetLinkMail({ to: 'ana@ejemplo.test', name: hostile, url });

    expect(mail.html).toContain('Hola, &lt;b&gt;Ana&lt;/b&gt;.');
    expect(mail.html).not.toContain('<b>Ana</b>');
    expect(mail.text.startsWith('Hola, <b>Ana</b>. ')).toBe(true);
  });

  it('escapes the address in the attributes', () => {
    const { html } = resetLinkMail({ to: 'ana@ejemplo.test', name: 'Ana', url: 'https://alfoli.ejemplo.test/?a="1"&b=<2>' });

    expect(html).not.toContain('a="1"');
    expect(html).toContain('a=&quot;1&quot;&amp;b=&lt;2&gt;');
  });

  it('greets without a name when there is none', () => {
    const mail = resetLinkMail({ to: 'ana@ejemplo.test', name: '  ', url });

    expect(mail.text.startsWith('Hola. Alguien pidió')).toBe(true);
    expect(mail.html).toContain('Hola. Alguien pidió');
  });
});

describe('passwordChangedMail', () => {
  const at = new Date('2026-12-20T20:05:00Z');
  const contactEmail = 'alfoli@ejemplo.test';
  const sentence =
    'Hola, Ana. La clave de su cuenta en Alfolí cambió el 20 de diciembre de 2026 a las 3:05 p. m. (hora de Colombia) ' +
    'y se cerraron sus sesiones abiertas.';

  it('keeps the approved plain text', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', at, contactEmail });

    expect(mail.to).toBe('ana@ejemplo.test');
    expect(mail.subject).toBe('Su clave de Alfolí cambió');
    expect(mail.text).toBe(`${sentence} Si no fue usted, escriba a alfoli@ejemplo.test.`);
  });

  it('is a notice without a button, with the contact as a mailto link', () => {
    const { html } = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana Gómez', at, contactEmail });

    expect(html).toContain('<title>Su clave de Alfolí cambió</title>');
    expect(html).toContain('>Su clave de Alfolí cambió</h1>');
    expect(html).toContain(sentence);
    expect(html).toContain('Si no fue usted, escriba a <a');
    expect(html).toContain('href="mailto:alfoli@ejemplo.test"');
    expect(html).not.toContain('v:roundrect');
    expect(html).not.toContain('class="a-btn"');
  });

  it('takes the day of Colombia, not the one of UTC, and says «a la» at one', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at: new Date('2027-01-01T06:00:00Z'), contactEmail });
    const late = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at: new Date('2027-01-01T03:30:00Z'), contactEmail });

    expect(mail.text).toContain('el 1 de enero de 2027 a la 1:00 a. m.');
    expect(late.text).toContain('el 31 de diciembre de 2026 a las 10:30 p. m.');
    expect(mail.html).toContain('el 1 de enero de 2027 a la 1:00 a. m.');
  });

  it('leaves out the line of the contact when there is none', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: 'Ana', at, contactEmail: null });

    expect(mail.text).toBe(sentence);
    expect(mail.html).toContain(sentence);
    expect(mail.html).not.toContain('Si no fue usted');
    expect(mail.html).not.toContain('mailto:');
  });

  it('escapes the name and the contact in the html and not in the text', () => {
    const mail = passwordChangedMail({ to: 'ana@ejemplo.test', name: hostile, at, contactEmail: 'a<b>"@ejemplo.test' });

    expect(mail.html).toContain('Hola, &lt;b&gt;Ana&lt;/b&gt;.');
    expect(mail.html).toContain('a&lt;b&gt;&quot;@ejemplo.test');
    expect(mail.html).not.toContain('<b>');
    expect(mail.text.startsWith('Hola, <b>Ana</b>. ')).toBe(true);
    expect(mail.text.endsWith('escriba a a<b>"@ejemplo.test.')).toBe(true);
  });
});
