import { parseSaveReports } from '@/domain/save-report';
import { getCurrentUser } from '@/server/current';
import { logSaveReports, MAX_BODY, maySendReports, readAtMost } from '@/server/save-reports';

const answer = (status: number) => new Response(null, { status });

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export async function POST(request: Request): Promise<Response> {
  const user = await getCurrentUser();
  if (!user) return answer(401);
  if (!maySendReports(user.id)) return answer(429);
  if (request.headers.get('content-type') !== 'application/json') return answer(415);
  const text = await readAtMost(request, MAX_BODY);
  if (text === null) return answer(413);
  const reports = parseSaveReports(parseJson(text));
  if (!reports) return answer(400);
  logSaveReports(reports);
  return answer(204);
}
