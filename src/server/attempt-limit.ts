import { BlockList, isIP } from 'node:net';

export type AttemptVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export type AttemptLimiter = { hit(key: string): AttemptVerdict };

const MAX_KEYS = 10_000;

export function maxAttemptsFrom(value: string | undefined, fallback: number): number {
  const max = Number(value);
  return Number.isInteger(max) && max > 0 ? max : fallback;
}

export function createAttemptLimiter(options: { max: number; windowMs: number; maxKeys?: number; now?: () => number }): AttemptLimiter {
  const { max, windowMs, maxKeys = MAX_KEYS, now = Date.now } = options;
  const windows = new Map<string, { startedAt: number; count: number }>();

  return {
    hit(key) {
      const current = now();
      const window = windows.get(key);
      if (!window || current - window.startedAt >= windowMs) {
        windows.delete(key);
        for (const [known, oldest] of windows) {
          if (windows.size < maxKeys && current - oldest.startedAt < windowMs) break;
          windows.delete(known);
        }
        windows.set(key, { startedAt: current, count: 1 });
        return { allowed: true };
      }
      if (window.count >= max) return { allowed: false, retryAfterSeconds: Math.ceil((window.startedAt + windowMs - current) / 1000) };
      window.count += 1;
      return { allowed: true };
    },
  };
}

function trustedList(entries: string[]): BlockList {
  const list = new BlockList();
  for (const entry of entries) {
    const [address, prefix] = entry.split('/');
    const family = isIP(address) === 6 ? 'ipv6' : 'ipv4';
    if (!isIP(address)) continue;
    if (prefix === undefined) list.addAddress(address, family);
    else list.addSubnet(address, Number(prefix), family);
  }
  return list;
}

export function clientIp(headers: { get(name: string): string | null }, trustedProxies: string[]): string {
  const chain = (headers.get('x-forwarded-for') ?? '')
    .split(',')
    .map((address) => address.trim())
    .filter(Boolean);
  if (chain.length === 0) return 'unknown';
  if (trustedProxies.length === 0) return chain.length === 1 && isIP(chain[0]) ? chain[0] : 'unknown';
  const trusted = trustedList(trustedProxies);
  for (let index = chain.length - 1; index >= 0; index -= 1) {
    const address = chain[index];
    if (!isIP(address)) return 'unknown';
    if (!trusted.check(address, isIP(address) === 6 ? 'ipv6' : 'ipv4')) return address;
  }
  return 'unknown';
}
