import ExcelJS from 'exceljs';
import type { FundLedgerFilters } from '@/domain/fund-ledger-filters';
import type { LedgerFilters } from '@/domain/ledger-filters';
import { ledgerSelection } from '@/domain/ledger-page';
import { downloadSnapshot, tableSheet, type DownloadContext, type PrintDownload } from '@/domain/table-download';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { streamedFile, TooManyRowsError, writeSheet, type DownloadFile } from './download';
import { flags } from './flags';
import type { Tx } from './tenancy';
import { inActiveChurchOf, type Context } from './treasury/context';
import { loadGeneralLedger } from './treasury/ledger';

async function contextOf(tx: Tx, { churchId, userId, role }: Context, at: Date): Promise<DownloadContext> {
  const church = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { name: true, nit: true, city: true } });
  const author = await tx.user.findUniqueOrThrow({ where: { id: userId }, select: { name: true } });
  return { church, author: { name: author.name, role }, at };
}

async function filteredLedger(tx: Tx, wanted: LedgerFilters) {
  const { book, accounts, fundId } = await loadGeneralLedger(tx);
  const { rows, filters, options } = ledgerSelection(book.rows, accounts, wanted);
  return { table: 'LEDGER', rows, filters, options, fundId } as const;
}

export function downloadLedger(db: Db, userId: string, wanted: LedgerFilters, now = new Date()): Promise<DownloadFile> {
  return streamedFile(db, userId, async (context) => {
    const { tx, churchId } = context;
    await flags.require(tx, churchId, 'table-download');
    const request = await filteredLedger(tx, wanted);
    const about = await contextOf(tx, context, now);
    const result = tableSheet(request, 'EXCEL', about);
    if (!result.ok) throw new TooManyRowsError(result.error);
    const { sheet } = result;
    return {
      fileName: sheet.fileName,
      write: async (sink) => {
        const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: sink, useStyles: true, useSharedStrings: false });
        workbook.creator = 'Alfolí';
        workbook.title = about.church.name;
        await writeSheet(workbook, { name: sheet.name, columns: sheet.columns }, sheet.rows, { heading: sheet.heading, totals: sheet.totals });
        await workbook.commit();
        await writeAuditLog(tx, { churchId, userId, action: 'church.tableDownloaded', entity: 'Church', entityId: churchId, after: downloadSnapshot(request) });
      },
    };
  });
}

export function printLedger(db: Db, userId: string, wanted: LedgerFilters, now = new Date()): Promise<PrintDownload> {
  return inActiveChurchOf(db, userId, async (context) => {
    const { tx, churchId } = context;
    await flags.require(tx, churchId, 'table-download');
    const request = await filteredLedger(tx, wanted);
    return tableSheet(request, 'PRINT', await contextOf(tx, context, now));
  });
}

export function downloadFundLedger(db: Db, userId: string, fundId: string, wanted: FundLedgerFilters, now = new Date()): Promise<DownloadFile> {
  throw new Error('Sin hacer');
}

export function printFundLedger(db: Db, userId: string, fundId: string, wanted: FundLedgerFilters, now = new Date()): Promise<PrintDownload> {
  throw new Error('Sin hacer');
}
