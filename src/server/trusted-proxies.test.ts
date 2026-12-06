import { describe, expect, it } from 'vitest';
import { parseTrustedProxies } from './trusted-proxies';

describe('parseTrustedProxies', () => {
  it('is empty when the variable is not set', () => {
    expect(parseTrustedProxies(undefined)).toEqual([]);
    expect(parseTrustedProxies('')).toEqual([]);
    expect(parseTrustedProxies('  ')).toEqual([]);
  });

  it('splits a comma separated list of addresses and ranges', () => {
    expect(parseTrustedProxies('172.18.0.2, 10.0.0.0/24 ,fd00::/8')).toEqual(['172.18.0.2', '10.0.0.0/24', 'fd00::/8']);
  });

  it('ignores empty entries', () => {
    expect(parseTrustedProxies('172.18.0.2,,')).toEqual(['172.18.0.2']);
  });
});
