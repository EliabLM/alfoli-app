import { exportChurch } from '@/server/church-export';
import { getDb } from '@/server/db';
import { fileResponse } from '../file-response';

export function POST(): Promise<Response> {
  return fileResponse('excel-export', (userId) => exportChurch(getDb(), userId));
}
