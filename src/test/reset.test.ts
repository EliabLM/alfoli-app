import { describe, expect, it } from 'vitest';
import { assertTestDatabase } from './reset';

describe('assertTestDatabase', () => {
  it('accepts a database whose name ends in _test', () => {
    expect(() => assertTestDatabase('alfoli_test')).not.toThrow();
  });

  it('refuses any other database, so tests never empty a real one', () => {
    expect(() => assertTestDatabase('alfoli')).toThrow(/alfoli/);
    expect(() => assertTestDatabase('alfoli_test_copia')).toThrow();
  });
});
