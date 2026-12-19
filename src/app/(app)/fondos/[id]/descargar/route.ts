import { readFundFilters } from '@/domain/fund-ledger-filters';
import { getDb } from '@/server/db';
import { downloadFundLedger } from '@/server/table-download';
import { fileResponse } from '../../../file-response';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await params;
  const filters = readFundFilters(new URL(request.url).searchParams);
  return fileResponse('table-download', (userId) => downloadFundLedger(getDb(), userId, id, filters));
}
