import { readFilters } from '@/domain/ledger-filters';
import { getDb } from '@/server/db';
import { downloadLedger } from '@/server/table-download';
import { fileResponse } from '../../file-response';

export function POST(request: Request): Promise<Response> {
  const filters = readFilters(new URL(request.url).searchParams);
  return fileResponse('table-download', (userId) => downloadLedger(getDb(), userId, filters));
}
