import { PassThrough, type Readable, type Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import type ExcelJS from 'exceljs';
import type { Cell, CellKind, SheetDefinition } from '@/domain/church-export';
import type { Db } from './db';
import { inActiveChurchOf, type Context } from './treasury/context';

export type DownloadFile = { fileName: string; body: Readable };

export type PreparedFile = { fileName: string; write: (sink: Writable) => Promise<void> };

const TRANSACTION_LIMIT = 5 * 60 * 1000;

const FORMATS: Record<CellKind, string | undefined> = {
  text: undefined,
  pesos: '"$"#,##0;-"$"#,##0',
  day: 'dd/mm/yyyy',
  moment: 'dd/mm/yyyy hh:mm',
};

type Rows = Iterable<Cell[]> | AsyncIterable<Cell[]>;

export async function writeSheet(book: ExcelJS.stream.xlsx.WorkbookWriter, definition: SheetDefinition, rows: Rows): Promise<void> {
  const sheet = book.addWorksheet(definition.name, { views: [{ state: 'frozen', ySplit: 1 }] });
  sheet.columns = definition.columns.map(({ width }) => ({ width }));
  const header = sheet.addRow(definition.columns.map(({ header: title }) => title));
  header.font = { bold: true };
  header.commit();
  for await (const cells of rows) {
    const row = sheet.addRow(cells);
    definition.columns.forEach(({ kind }, index) => {
      const format = FORMATS[kind];
      if (format) row.getCell(index + 1).numFmt = format;
    });
    row.commit();
  }
  await sheet.commit();
}

export function streamedFile(db: Db, userId: string, prepare: (context: Context) => Promise<PreparedFile>): Promise<DownloadFile> {
  return new Promise((resolve, reject) => {
    const body = new PassThrough();
    const inner = new PassThrough();
    let started = false;
    inner.on('error', () => body.destroy());
    inner.pipe(body, { end: false });
    body.once('close', () => inner.destroy());
    inActiveChurchOf(
      db,
      userId,
      async (context) => {
        const { fileName, write } = await prepare(context);
        started = true;
        resolve({ fileName, body });
        await write(inner);
      },
      TRANSACTION_LIMIT,
    ).then(
      async () => {
        try {
          await finished(inner);
          body.end();
        } catch {
          body.destroy();
        }
      },
      (error: unknown) => {
        reject(error);
        body.destroy(started && error instanceof Error ? error : undefined);
      },
    );
  });
}
