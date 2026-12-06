const REQUIRED_ENV = ['DATABASE_URL_APP', 'BETTER_AUTH_SECRET', 'BETTER_AUTH_URL'] as const;

/** Runs once when the server starts: without its configuration it does not start. */
export function register() {
  const missing = REQUIRED_ENV.filter((name) => !process.env[name]);
  if (missing.length > 0) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}
