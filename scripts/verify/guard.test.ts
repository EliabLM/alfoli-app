import { describe, expect, it } from 'vitest';
import { assertSafeDatabase, parseFlagList, VERIFY_PORT } from './guard';

describe('assertSafeDatabase', () => {
  it.each([
    'postgresql://owner:secret@127.0.0.1:5433/alfoli_dev',
    'postgresql://owner:secret@localhost:5432/alfoli',
    'postgresql://owner:secret@[::1]:5432/alfoli_verify_test',
    'postgres://owner@127.0.0.1/alfoli',
  ])('accepts a local database: %s', (url) => {
    expect(() => assertSafeDatabase(url)).not.toThrow();
  });

  it.each([
    'postgresql://owner:secret@db.example.com:5432/alfoli_dev',
    'postgresql://owner:secret@10.0.0.5:5432/alfoli_dev',
    'postgresql://owner:secret@alfoli-db:5432/alfoli_dev',
  ])('refuses a host that is not this machine: %s', (url) => {
    expect(() => assertSafeDatabase(url)).toThrow(/no es de esta máquina/);
  });

  it.each(['alfoli_prod', 'alfoli-produccion', 'PROD', 'alfoli_live'])('refuses a database that looks like production: %s', (name) => {
    expect(() => assertSafeDatabase(`postgresql://owner:secret@127.0.0.1:5432/${name}`)).toThrow(/parece de producción/);
  });

  it('refuses a missing or malformed url', () => {
    expect(() => assertSafeDatabase('')).toThrow(/DATABASE_URL/);
    expect(() => assertSafeDatabase('no es una url')).toThrow(/DATABASE_URL/);
  });

  it('never repeats the password in its message', () => {
    for (const url of ['postgresql://owner:hunter2@db.example.com/alfoli', 'postgresql://owner:hunter2@127.0.0.1/alfoli_prod']) {
      let message = '';
      try {
        assertSafeDatabase(url);
      } catch (error) {
        message = (error as Error).message;
      }
      expect(message).not.toBe('');
      expect(message).not.toContain('hunter2');
    }
  });
});

describe('parseFlagList', () => {
  it('splits by commas, trims and drops empty and repeated keys', () => {
    expect(parseFlagList('a, b,,c ,a')).toEqual(['a', 'b', 'c']);
  });

  it('is empty without a list', () => {
    expect(parseFlagList(undefined)).toEqual([]);
    expect(parseFlagList('')).toEqual([]);
  });
});

describe('VERIFY_PORT', () => {
  it('is the fixed port of Alfolí', () => {
    expect(VERIFY_PORT).toBe(3201);
  });
});
