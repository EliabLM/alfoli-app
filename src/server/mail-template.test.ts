import { describe, expect, it } from 'vitest';
import {
  escapeHtml,
  mailButton,
  mailHeading,
  mailLayout,
  mailLink,
  mailLinkLine,
  mailNotice,
  mailParagraph,
  mailRule,
} from './mail-template';

const hostile = `<b>Ana</b> & "Co" 'x'`;
const hostileEscaped = '&lt;b&gt;Ana&lt;/b&gt; &amp; &quot;Co&quot; &#39;x&#39;';

describe('escapeHtml', () => {
  it('escapes the five characters that open or close markup', () => {
    expect(escapeHtml(hostile)).toBe(hostileEscaped);
  });

  it('does not escape twice what it already escaped once per call', () => {
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
  });

  it('leaves accents and plain text as they are', () => {
    expect(escapeHtml('Alfolí: clave nueva')).toBe('Alfolí: clave nueva');
  });
});

describe('mailLayout', () => {
  const html = mailLayout({ subject: 'Su clave de Alfolí cambió', body: '<p>cuerpo</p>' });

  it('is a Spanish document with the subject as title and the body inside', () => {
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('<html lang="es"');
    expect(html).toContain('<title>Su clave de Alfolí cambió</title>');
    expect(html).toContain('<p>cuerpo</p>');
  });

  it('escapes the subject in the title', () => {
    expect(mailLayout({ subject: hostile, body: '' })).toContain(`<title>${hostileEscaped}</title>`);
  });

  it('is a 600 px card made of tables with inline styles', () => {
    expect(html).toContain('role="presentation"');
    expect(html).toContain('max-width:600px');
    expect(html).toContain('width="600"');
    expect(html).toMatch(/<td[^>]*style="/);
  });

  it('has the brand in text and the footer', () => {
    expect(html).toContain('>Alfolí</td>');
    expect(html).toContain('Alfolí · correo automático de su cuenta. No responda a este mensaje.');
  });

  it('has system fonts as fallback', () => {
    expect(html).toContain('Georgia');
    expect(html).toContain('Arial');
  });

  it('declares the light and the dark scheme', () => {
    expect(html).toContain('<meta name="color-scheme" content="light dark">');
    expect(html).toContain('prefers-color-scheme: dark');
  });

  it('has no images, scripts, external styles or tracking', () => {
    expect(html).not.toMatch(/<img|<script|<link|<iframe|url\(|@import/i);
    expect(html).not.toMatch(/https?:\/\//);
  });
});

describe('the parts', () => {
  it('escapes the text of a heading and of a paragraph', () => {
    expect(mailHeading(hostile)).toContain(hostileEscaped);
    expect(mailParagraph([hostile])).toContain(hostileEscaped);
    expect(mailParagraph([hostile])).not.toContain('<b>');
  });

  it('puts a link inside a paragraph without escaping the link twice', () => {
    const paragraph = mailParagraph(['Escriba a ', mailLink('mailto:a@ejemplo.test', 'a@ejemplo.test'), '.']);

    expect(paragraph).toContain('Escriba a <a');
    expect(paragraph).toContain('href="mailto:a@ejemplo.test"');
    expect(paragraph).toContain('>a@ejemplo.test</a>.');
  });

  it('escapes the address and the text of a link', () => {
    const link = mailLink('https://alfoli.ejemplo.test/?a="1"&b=<2>', hostile).html;

    expect(link).toContain('href="https://alfoli.ejemplo.test/?a=&quot;1&quot;&amp;b=&lt;2&gt;"');
    expect(link).toContain(hostileEscaped);
  });

  it('draws a muted paragraph with the muted class', () => {
    expect(mailParagraph(['x'], { muted: true })).toContain('a-mut');
    expect(mailParagraph(['x'])).not.toContain('a-mut');
  });

  it('builds a button that opens the address, for Outlook too', () => {
    const url = 'https://alfoli.ejemplo.test/clave-nueva/token-de-prueba';
    const button = mailButton('Poner clave nueva', url);

    expect(button).toContain(`<a href="${url}"`);
    expect(button).toContain('>Poner clave nueva</a>');
    expect(button).toContain('v:roundrect');
    expect(button).toContain(`href="${url}" style="height:48px`);
  });

  it('escapes the address in the attribute of the button', () => {
    const button = mailButton(hostile, 'https://alfoli.ejemplo.test/"><script>x</script>');

    expect(button).not.toContain('<script>');
    expect(button).toContain(hostileEscaped);
  });

  it('writes the address as a link line', () => {
    const line = mailLinkLine('https://alfoli.ejemplo.test/clave-nueva/token-de-prueba');

    expect(line).toContain('href="https://alfoli.ejemplo.test/clave-nueva/token-de-prueba"');
    expect(line).toContain('>https://alfoli.ejemplo.test/clave-nueva/token-de-prueba</a>');
    expect(mailLinkLine('https://a.test/"<')).not.toContain('"<');
  });

  it('draws a notice box with its text escaped and without a button', () => {
    const notice = mailNotice([hostile]);

    expect(notice).toContain('a-box');
    expect(notice).toContain(hostileEscaped);
    expect(notice).not.toContain('<a ');
  });

  it('draws a rule above its content', () => {
    expect(mailRule('<p>x</p>')).toContain('<p>x</p>');
    expect(mailRule('<p>x</p>')).toContain('border-top');
  });
});
