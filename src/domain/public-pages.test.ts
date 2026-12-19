import { describe, expect, it } from 'vitest';
import {
  ALFOLI_NOTICE_PATH,
  churchPolicyPath,
  isPublicChurchId,
  policyLinks,
  PUBLIC_ID_ALPHABET,
  PUBLIC_ID_LENGTH,
  publicUrl,
  shortUrl,
  TERMS_PATH,
} from './public-pages';

describe('isPublicChurchId', () => {
  it('accepts ten characters of the unambiguous alphabet', () => {
    expect(PUBLIC_ID_LENGTH).toBe(10);
    expect(isPublicChurchId('k7m2x9qa3b')).toBe(true);
  });

  it('never uses the characters that read alike', () => {
    for (const letter of ['i', 'l', 'o', 'u']) expect(PUBLIC_ID_ALPHABET).not.toContain(letter);
    expect(PUBLIC_ID_ALPHABET).toHaveLength(32);
  });

  it.each([
    ['', 'empty'],
    ['k7m2x9qa3', 'one short'],
    ['k7m2x9qa3bc', 'one long'],
    ['K7M2X9QA3B', 'upper case'],
    ['k7m2x9qa3o', 'an ambiguous letter'],
    ['k7m2x9qa3-', 'a symbol'],
    ['k7m2x9qa3 ', 'a space'],
    ["k7m2x9';--", 'an injection'],
  ])('rejects %j (%s)', (value) => {
    expect(isPublicChurchId(value)).toBe(false);
  });
});

describe('public addresses', () => {
  it('puts the church policy under /p/', () => {
    expect(churchPolicyPath('k7m2x9qa3b')).toBe('/p/k7m2x9qa3b');
  });

  it('names the terms and the Alfolí notice by fixed paths', () => {
    expect(TERMS_PATH).toBe('/terminos');
    expect(ALFOLI_NOTICE_PATH).toBe('/aviso-de-privacidad');
  });

  it('joins the base address and a path without doubling the slash', () => {
    expect(publicUrl('https://alfoli.example', '/p/k7m2x9qa3b')).toBe('https://alfoli.example/p/k7m2x9qa3b');
    expect(publicUrl('https://alfoli.example/', '/p/k7m2x9qa3b')).toBe('https://alfoli.example/p/k7m2x9qa3b');
  });

  it('shows an address without the scheme, as it is printed on the envelope', () => {
    expect(shortUrl('https://alfoli.example/p/k7m2x9qa3b')).toBe('alfoli.example/p/k7m2x9qa3b');
    expect(shortUrl('http://127.0.0.1:3000/p/k7m2x9qa3b')).toBe('127.0.0.1:3000/p/k7m2x9qa3b');
  });
});

describe('policyLinks', () => {
  const base = 'https://alfoli.example/';

  it('gives the two public addresses when the public pages are on', () => {
    expect(policyLinks({ baseUrl: base, publicId: 'k7m2x9qa3b', enabled: true })).toEqual({
      churchPolicy: 'https://alfoli.example/p/k7m2x9qa3b',
      alfoliPolicy: 'https://alfoli.example/aviso-de-privacidad',
    });
  });

  it('gives no address while they are off, so the texts keep their gap and point nowhere', () => {
    expect(policyLinks({ baseUrl: base, publicId: 'k7m2x9qa3b', enabled: false })).toEqual({ churchPolicy: null, alfoliPolicy: null });
  });

  it('gives the address of Alfolí alone when there is no church, as in the terms page', () => {
    expect(policyLinks({ baseUrl: base, publicId: null, enabled: true })).toEqual({
      churchPolicy: null,
      alfoliPolicy: 'https://alfoli.example/aviso-de-privacidad',
    });
  });
});
