import { downloadHeader } from '@/domain/church-export';
import { isLegendKind, type LegendKind } from '@/domain/envelope-legend';
import { appAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { downloadEnvelopeLegend, type LegendFormat } from '@/server/envelope-legend';
import { flags } from '@/server/flags';
import { publicBaseUrl } from '@/server/public-url';
import { NotAllowedError } from '@/server/treasury/context';

const FAILED = 'No pudimos preparar la leyenda. Intente de nuevo.';

const refuse = (status: number, error?: string) => (error ? Response.json({ error }, { status }) : new Response(null, { status }));

async function asked(request: Request): Promise<{ kind: LegendKind; format: LegendFormat } | null> {
  try {
    const { kind, format } = (await request.json()) as { kind?: unknown; format?: unknown };
    if (typeof kind !== 'string' || !isLegendKind(kind)) return null;
    if (format !== 'TEXT' && format !== 'PRINT') return null;
    return { kind, format };
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const access = await appAccess();
  if (!access.ok) return refuse(access.redirectTo === '/login' ? 401 : 403);
  const { user, church } = access;
  if (!church) return refuse(403);
  if (!(await flags.enabledFor(getDb(), church.id)).has('envelope-legend')) return refuse(404);
  const wanted = await asked(request);
  if (!wanted) return refuse(400);
  try {
    const { fileName, text } = await downloadEnvelopeLegend(getDb(), user.id, { ...wanted, baseUrl: publicBaseUrl() });
    if (wanted.format === 'PRINT') return new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
    return new Response(text, {
      headers: {
        'content-type': 'text/plain; charset=utf-8',
        'content-disposition': downloadHeader(fileName),
        'cache-control': 'no-store',
      },
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return refuse(403, error.message);
    console.error('legend_download_failed', error);
    return refuse(500, FAILED);
  }
}
