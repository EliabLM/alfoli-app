const REQUIRED_ENV = ['DATABASE_URL_APP', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_URL'] as const;

export function register() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}
