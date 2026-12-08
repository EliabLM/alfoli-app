import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BRAND_COLOR, FAVICON_GLYPH } from '@/lib/brand';
import manifest from './manifest';

/**
 * The «A» of Alfolí (ALF-34, Design «Ícono de la A y pestaña»): white on the
 * brand green, drawn as a path so it does not wait for any font.
 */
const read = (...path: string[]) => readFileSync(join(process.cwd(), ...path));

/** Size and whether it has an alpha channel, from the IHDR chunk of a PNG. */
function png(file: Buffer) {
  expect(file.subarray(1, 4).toString()).toBe('PNG');
  return { width: file.readUInt32BE(16), height: file.readUInt32BE(20), alpha: [4, 6].includes(file[25]) };
}

describe('brand icons', () => {
  it('the green of the mark is the primary color of the light theme', () => {
    expect(BRAND_COLOR).toBe('#1f5c45');
    expect(read('src', 'app', 'globals.css').toString()).toContain(`--primary: ${BRAND_COLOR};`);
  });

  it('icon.svg draws the heavier «A» of the small sizes, without text', () => {
    const svg = read('src', 'app', 'icon.svg').toString();
    expect(svg).toContain(`fill="${BRAND_COLOR}"`);
    expect(svg).toContain(`d="${FAVICON_GLYPH}"`);
    expect(svg).not.toContain('<text');
  });

  it('favicon.ico holds the sizes 16 and 32', () => {
    const ico = read('src', 'app', 'favicon.ico');
    const sizes = Array.from({ length: ico.readUInt16LE(4) }, (_, i) => ico[6 + i * 16]);
    expect(sizes).toEqual([16, 32]);
  });

  it('apple-icon.png is a full 180 square, without transparency', () => {
    expect(png(read('src', 'app', 'apple-icon.png'))).toEqual({ width: 180, height: 180, alpha: false });
  });

  it('the manifest offers the 512 icon as maskable', () => {
    const { short_name, icons } = manifest();
    expect(short_name).toBe('Alfolí');
    expect(icons).toContainEqual({ src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' });
    expect(png(read('public', 'icon-512.png'))).toEqual({ width: 512, height: 512, alpha: false });
  });
});
