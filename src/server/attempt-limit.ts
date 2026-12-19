export type AttemptVerdict = { allowed: true } | { allowed: false; retryAfterSeconds: number };

export type AttemptLimiter = { hit(key: string): AttemptVerdict };

export function createAttemptLimiter(options: { max: number; windowMs: number; now?: () => number }): AttemptLimiter {
  void options;
  return { hit: () => ({ allowed: true }) };
}

export function clientIp(headers: { get(name: string): string | null }, trustedProxies: string[]): string {
  void headers;
  void trustedProxies;
  return 'unknown';
}
