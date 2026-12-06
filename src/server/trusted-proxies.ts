/**
 * Proxies whose X-Forwarded-For hops Better Auth skips to find the client IP
 * (the sign in rate limit keys on it). Comes from AUTH_TRUSTED_PROXIES, a
 * comma separated list of IPs or CIDR ranges. Unset: only a single IP in
 * the header is trusted, which is what Traefik sends when it is the only
 * proxy in front of the app.
 */
export function parseTrustedProxies(value: string | undefined): string[] {
  return (value ?? '')
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}
