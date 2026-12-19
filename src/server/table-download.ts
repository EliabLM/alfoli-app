import ExcelJS from 'exceljs';
import { filterFundRows, type FundLedgerFilters } from '@/domain/fund-ledger-filters';
import type { LedgerFilters } from '@/domain/ledger-filters';
import { ledgerSelection } from '@/domain/ledger-page';
import type { MemberFilters } from '@/domain/member-filters';
import { memberSelection } from '@/domain/member-page';
import { NO_TITHES } from '@/domain/members';
import { DOWNLOAD_LIMIT, downloadSnapshot, tableSheet, type DownloadContext, type MembersPrintDownload, type PrintDownload } from '@/domain/table-download';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import { NotFoundError, streamedFile, TooManyRowsError, writeSheet, type DownloadFile, type PreparedFile } from './download';
import { flags } from './flags';
import type { Tx } from './tenancy';
import { inActiveChurchOf, type Context } from './treasury/context';
import { loadGeneralLedger } from './treasury/ledger';
import { loadMembers, withTithes } from './treasury/members';
import { loadFundBook } from './treasury/outflows';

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

async function filteredFundLedger(tx: Tx, fundId: string, wanted: FundLedgerFilters) {
  const loaded = await loadFundBook(tx, fundId);
  if (!loaded) throw new NotFoundError('El fondo no existe.');
  const members = (await loadMembers(tx)).map(({ id, name }) => ({ id, name }));
  return { table: 'FUND_LEDGER', fundId: loaded.fund.id, fundName: loaded.fund.name, rows: filterFundRows(loaded.book.rows, wanted), filters: wanted, members } as const;
}

type Request = Awaited<ReturnType<typeof filteredLedger>> | Awaited<ReturnType<typeof filteredFundLedger>> | Awaited<ReturnType<typeof filteredMembers>>;

function excelFile(tx: Tx, context: Context, request: Request, about: DownloadContext): PreparedFile {
  const result = tableSheet(request, 'EXCEL', about);
  if (!result.ok) throw new TooManyRowsError(result.error);
  const { sheet } = result;
  const { churchId, userId } = context;
  return {
    fileName: sheet.fileName,
    write: async (sink) => {
      const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: sink, useStyles: true, useSharedStrings: false });
      workbook.creator = 'Alfolí';
      workbook.title = about.church.name;
      await writeSheet(workbook, { name: sheet.name, columns: sheet.columns }, sheet.rows, { heading: sheet.heading, totals: sheet.totals, net: sheet.net ?? undefined });
      await workbook.commit();
      await writeAuditLog(tx, { churchId, userId, action: 'church.tableDownloaded', entity: 'Church', entityId: churchId, after: downloadSnapshot(request) });
    },
  };
}

export function downloadLedger(db: Db, userId: string, wanted: LedgerFilters, now = new Date()): Promise<DownloadFile> {
  return streamedFile(db, userId, async (context) => {
    await flags.require(context.tx, context.churchId, 'table-download');
    const request = await filteredLedger(context.tx, wanted);
    return excelFile(context.tx, context, request, await contextOf(context.tx, context, now));
  });
}

export function downloadFundLedger(db: Db, userId: string, fundId: string, wanted: FundLedgerFilters, now = new Date()): Promise<DownloadFile> {
  return streamedFile(db, userId, async (context) => {
    await flags.require(context.tx, context.churchId, 'table-download');
    const request = await filteredFundLedger(context.tx, fundId, wanted);
    return excelFile(context.tx, context, request, await contextOf(context.tx, context, now));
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


export function printFundLedger(db: Db, userId: string, fundId: string, wanted: FundLedgerFilters, now = new Date()): Promise<PrintDownload> {
  return inActiveChurchOf(db, userId, async (context) => {
    const { tx, churchId } = context;
    await flags.require(tx, churchId, 'table-download');
    const request = await filteredFundLedger(tx, fundId, wanted);
    return tableSheet(request, 'PRINT', await contextOf(tx, context, now));
  });
}

async function filteredMembers(tx: Tx, churchId: string, wanted: MemberFilters) {
  const shown = memberSelection(await loadMembers(tx), wanted);
  const rows = shown.length > DOWNLOAD_LIMIT ? shown.map((member) => ({ ...member, ...NO_TITHES })) : await withTithes(tx, shown);
  const claims = await flags.isEnabled(tx, churchId, 'member-claim');
  return { table: 'MEMBERS', rows, filters: wanted, claims } as const;
}

export function downloadMembers(db: Db, userId: string, wanted: MemberFilters, now = new Date()): Promise<DownloadFile> {
  return streamedFile(db, userId, async (context) => {
    await flags.require(context.tx, context.churchId, 'table-download');
    const request = await filteredMembers(context.tx, context.churchId, wanted);
    return excelFile(context.tx, context, request, await contextOf(context.tx, context, now));
  });
}

export function printMembers(db: Db, userId: string, wanted: MemberFilters, now = new Date()): Promise<MembersPrintDownload> {
  return inActiveChurchOf(db, userId, async (context) => {
    const { tx, churchId } = context;
    await flags.require(tx, churchId, 'table-download');
    const request = await filteredMembers(tx, churchId, wanted);
    return tableSheet(request, 'PRINT', await contextOf(tx, context, now));
  });
}
