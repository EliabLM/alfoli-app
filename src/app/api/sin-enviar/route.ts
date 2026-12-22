import { appAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { NotAllowedError, receiveUnsent } from '@/server/treasury';
import { parseUnsentBody } from '@/server/unsent-body';

const MAX_BODY = 64 * 1024;

const status = (code: number) => new Response(null, { status: code });

export async function POST(request: Request): Promise<Response> {
  const access = await appAccess();
  if (!access.ok) return status(access.redirectTo === '/login' ? 401 : 403);
  if (request.headers.get('content-type')?.split(';')[0].trim() !== 'application/json') return status(415);
  const text = await request.text();
  if (text.length > MAX_BODY) return status(413);
  const body = parseUnsentBody(text);
  if (!body) return status(400);
  try {
    return Response.json(await receiveUnsent(getDb(), access.user.id, body.item, body.owner));
  } catch (error) {
    if (error instanceof NotAllowedError) return status(403);
    throw error;
  }
}
