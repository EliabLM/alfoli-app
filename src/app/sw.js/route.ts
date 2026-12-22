import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { serviceWorkerScript } from './worker';

export const dynamic = 'force-dynamic';

function buildId(): string {
  try {
    return readFileSync(join(process.cwd(), '.next', 'BUILD_ID'), 'utf8').trim();
  } catch {
    return 'development';
  }
}

export function GET() {
  return new Response(serviceWorkerScript(buildId()), {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate' },
  });
}
