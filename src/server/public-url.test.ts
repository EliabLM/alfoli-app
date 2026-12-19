import { describe, expect, it } from 'vitest';
import { publicBaseUrl } from './public-url';

describe('publicBaseUrl', () => {
  it('is the public address of the app, the one the sessions use', () => {
    expect(publicBaseUrl({ BETTER_AUTH_URL: 'https://alfoli.example' })).toBe('https://alfoli.example');
  });

  it('drops the closing slash, so the paths can be joined to it', () => {
    expect(publicBaseUrl({ BETTER_AUTH_URL: 'https://alfoli.example/' })).toBe('https://alfoli.example');
  });

  it('is empty when the server has none, which leaves the addresses relative', () => {
    expect(publicBaseUrl({})).toBe('');
  });
});
