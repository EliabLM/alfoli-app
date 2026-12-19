import { Readable } from 'node:stream';
import type { ChurchFlagKey } from '@/domain/flag-registry';
import { downloadHeader } from '@/domain/church-export';
import { appAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { NotFoundError, TooManyRowsError, type DownloadFile } from '@/server/download';
import { flags } from '@/server/flags';
import { NotAllowedError } from '@/server/treasury/context';

const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const FAILED = 'No pudimos preparar el archivo. Intente de nuevo.';

const refuse = (status: number, error?: string) => (error ? Response.json({ error }, { status }) : new Response(null, { status }));

export async function fileResponse(flag: ChurchFlagKey, prepare: (userId: string) => Promise<DownloadFile>): Promise<Response> {
  const access = await appAccess();
  if (!access.ok) return refuse(access.redirectTo === '/login' ? 401 : 403);
  const { user, church } = access;
  if (!church) return refuse(403);
  if (!(await flags.enabledFor(getDb(), church.id)).has(flag)) return refuse(404);
  try {
    const { fileName, body } = await prepare(user.id);
    return new Response(Readable.toWeb(body) as ReadableStream, {
      headers: { 'content-type': XLSX, 'content-disposition': downloadHeader(fileName), 'cache-control': 'no-store' },
    });
  } catch (error) {
    if (error instanceof NotAllowedError) return refuse(403, error.message);
    if (error instanceof NotFoundError) return refuse(404);
    if (error instanceof TooManyRowsError) return refuse(422, error.message);
    console.error('download_failed', flag, error);
    return refuse(500, FAILED);
  }
}
