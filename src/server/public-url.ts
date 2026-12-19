type Env = Record<string, string | undefined>;

export function publicBaseUrl(env: Env = process.env): string {
  return (env.BETTER_AUTH_URL ?? '').replace(/\/+$/, '');
}
