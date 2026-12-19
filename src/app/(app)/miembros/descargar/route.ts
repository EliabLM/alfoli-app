import { readMemberFilters } from '@/domain/member-filters';
import { getDb } from '@/server/db';
import { downloadMembers } from '@/server/table-download';
import { fileResponse } from '../../file-response';

export async function POST(request: Request): Promise<Response> {
  const filters = readMemberFilters(new URL(request.url).searchParams);
  return fileResponse('table-download', (userId) => downloadMembers(getDb(), userId, filters));
}
