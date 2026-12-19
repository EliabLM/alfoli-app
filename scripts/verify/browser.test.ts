import { describe, expect, it } from 'vitest';
import { captureFileName, evidenceDirectory, verifyUrl } from './browser';

describe('captureFileName', () => {
  it('says the screen and the width', () => {
    expect(captureFileName('libro', 'laptop')).toBe('libro-laptop-1366.png');
    expect(captureFileName('libro', 'celular')).toBe('libro-celular-390.png');
  });

  it('accepts lowercase words, digits and dashes', () => {
    expect(captureFileName('fondo-general-2', 'laptop')).toBe('fondo-general-2-laptop-1366.png');
  });

  it.each(['', '../libro', 'a/b', 'Libro', 'libro final', '-libro'])('refuses the screen name «%s»', (screen) => {
    expect(() => captureFileName(screen, 'laptop')).toThrow(/nombre de la pantalla/i);
  });
});

describe('evidenceDirectory', () => {
  it('is where the comparison asked the script to leave its captures', () => {
    expect(evidenceDirectory({ VERIFY_OUT: '/tmp/evidencia/antes' })).toBe('/tmp/evidencia/antes');
  });

  it('asks for the folder when the script runs on its own', () => {
    expect(() => evidenceDirectory({})).toThrow(/VERIFY_OUT/);
  });
});

describe('verifyUrl', () => {
  it('points at the verify port by default', () => {
    expect(verifyUrl(undefined, {})).toBe('http://127.0.0.1:3201');
  });

  it('follows the address the comparison is serving', () => {
    expect(verifyUrl(undefined, { VERIFY_BASE_URL: 'http://127.0.0.1:3999' })).toBe('http://127.0.0.1:3999');
  });

  it('keeps an explicit port', () => {
    expect(verifyUrl(4000, {})).toBe('http://127.0.0.1:4000');
  });
});
