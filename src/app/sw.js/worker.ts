export const SHELL_PATH = '/sin-conexion';

export const CACHE_PREFIX = 'alfoli-app-';

export function serviceWorkerScript(version: string): string {
  return `void ${JSON.stringify(version)};`;
}
