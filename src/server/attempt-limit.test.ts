import { describe, expect, it } from 'vitest';
import { clientIp, createAttemptLimiter } from './attempt-limit';

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => (now += ms) };
}

describe('createAttemptLimiter', () => {
  it('lets a key through up to the maximum and then rejects it, saying how long to wait', () => {
    const time = clock();
    const limiter = createAttemptLimiter({ max: 3, windowMs: 60_000, now: time.now });

    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
    time.advance(20_000);
    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: false, retryAfterSeconds: 40 });
  });

  it('counts each key on its own', () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000, now: clock().now });

    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
    expect(limiter.hit('2.2.2.2')).toEqual({ allowed: true });
    expect(limiter.hit('1.1.1.1')).toMatchObject({ allowed: false });
  });

  it('forgets a key once its window has passed', () => {
    const time = clock();
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000, now: time.now });

    limiter.hit('1.1.1.1');
    expect(limiter.hit('1.1.1.1')).toMatchObject({ allowed: false });
    time.advance(60_000);
    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
  });

  it('keeps rejecting while the key keeps trying inside the window', () => {
    const time = clock();
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000, now: time.now });

    limiter.hit('1.1.1.1');
    time.advance(59_000);
    expect(limiter.hit('1.1.1.1')).toMatchObject({ allowed: false });
    time.advance(1_000);
    expect(limiter.hit('1.1.1.1')).toEqual({ allowed: true });
  });
});

describe('the memory of createAttemptLimiter', () => {
  it('forgets the oldest key once it holds its maximum, even with every window open', () => {
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000, maxKeys: 2, now: clock().now });
    for (const key of ['uno', 'dos', 'tres']) limiter.hit(key);

    expect(limiter.hit('tres').allowed).toBe(false);
    expect(limiter.hit('dos').allowed).toBe(false);
    expect(limiter.hit('uno').allowed).toBe(true);
  });

  it('counts a key that starts a new window as the newest one', () => {
    const time = clock();
    const limiter = createAttemptLimiter({ max: 1, windowMs: 60_000, maxKeys: 2, now: time.now });
    limiter.hit('uno');
    time.advance(30_000);
    limiter.hit('dos');
    time.advance(31_000);
    limiter.hit('uno');
    limiter.hit('tres');

    expect(limiter.hit('uno').allowed).toBe(false);
    expect(limiter.hit('dos').allowed).toBe(true);
  });
});

describe('clientIp', () => {
  const headers = (forwarded: string | null) => ({ get: (name: string) => (name.toLowerCase() === 'x-forwarded-for' ? forwarded : null) });

  it('takes the address the proxy forwarded when it is the only one', () => {
    expect(clientIp(headers('203.0.113.7'), [])).toBe('203.0.113.7');
  });

  it('shares one key when there is no address or the chain cannot be trusted', () => {
    expect(clientIp(headers(null), [])).toBe('unknown');
    expect(clientIp(headers('203.0.113.7, 10.0.0.1'), [])).toBe('unknown');
  });

  it('skips the trusted proxies, listed or in a range, to reach the client', () => {
    expect(clientIp(headers('203.0.113.7, 172.18.0.2'), ['172.18.0.2'])).toBe('203.0.113.7');
    expect(clientIp(headers('203.0.113.7, 10.0.0.5, 10.0.0.9'), ['10.0.0.0/24'])).toBe('203.0.113.7');
  });

  it('does not believe an address the client invented in front of the proxies', () => {
    expect(clientIp(headers('1.2.3.4, 203.0.113.7, 172.18.0.2'), ['172.18.0.2'])).toBe('203.0.113.7');
  });

  it('shares one key when every address in the chain is a trusted proxy', () => {
    expect(clientIp(headers('172.18.0.2'), ['172.18.0.2'])).toBe('unknown');
  });
});
