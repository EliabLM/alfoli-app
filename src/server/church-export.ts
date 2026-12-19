import { Readable, type Writable } from 'node:stream';
import type { Db } from './db';
import type { Tx } from './tenancy';

export type ChurchExportFile = { fileName: string; body: Readable };

export async function churchFileName(_tx: Tx, churchId: string, now = new Date()): Promise<string> {
  return churchId && now ? '' : '';
}

export async function writeChurchWorkbook(_tx: Tx, _churchId: string, sink: Writable): Promise<void> {
  sink.end();
}

export async function exportChurch(_db: Db, _userId: string, _now = new Date()): Promise<ChurchExportFile> {
  return { fileName: '', body: Readable.from([]) };
}
