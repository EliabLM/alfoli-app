import { buildId } from '@/server/build-id';
import { serviceWorkerScript } from './worker';

export const dynamic = 'force-dynamic';

export function GET() {
  return new Response(serviceWorkerScript(buildId()), {
    headers: { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-cache, no-store, must-revalidate' },
  });
}
