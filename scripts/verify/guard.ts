export const VERIFY_PORT = 3201;

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const PRODUCTION_NAME = /prod|live/i;

export function assertSafeDatabase(url: string): void {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new Error('Falta DATABASE_URL, o no es una dirección de PostgreSQL válida.');
  }
  if (!/^postgres(ql)?:$/.test(parsed.protocol)) {
    throw new Error('Falta DATABASE_URL, o no es una dirección de PostgreSQL válida.');
  }
  if (!LOCAL_HOSTS.has(parsed.hostname)) {
    throw new Error(`La base está en «${parsed.hostname}», que no es de esta máquina: no se levanta contra ella.`);
  }
  const database = decodeURIComponent(parsed.pathname.slice(1));
  if (PRODUCTION_NAME.test(database)) {
    throw new Error(`La base «${database}» parece de producción: no se levanta contra ella.`);
  }
}

export function parseFlagList(raw: string | undefined): string[] {
  return [...new Set((raw ?? '').split(',').map((key) => key.trim()).filter(Boolean))];
}
