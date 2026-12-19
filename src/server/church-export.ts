import { PassThrough, type Readable, type Writable } from 'node:stream';
import { finished } from 'node:stream/promises';
import ExcelJS from 'exceljs';
import {
  accountCells,
  auditCells,
  AUDIT_SHEET,
  ACCOUNTS_SHEET,
  exportFileName,
  FUNDS_SHEET,
  fundCells,
  LEDGER_SHEET,
  ledgerSheetRows,
  LINE_ITEMS_SHEET,
  lineItemCells,
  MEMBERS_SHEET,
  memberCells,
  MINISTRIES_SHEET,
  ministryCells,
  OUTFLOWS_SHEET,
  outflowCells,
  RECONCILIATIONS_SHEET,
  TOTALS_SHEET,
  totalsRows,
  reconciliationCells,
  type Cell,
  type CellKind,
  type SheetDefinition,
} from '@/domain/church-export';
import { fundLedger } from '@/domain/fund-ledger';
import { ledger } from '@/domain/ledger';
import { centsFromDecimal } from '@/domain/money';
import { localDate } from '@/domain/time';
import { writeAuditLog } from './audit';
import type { Db } from './db';
import type { Tx } from './tenancy';
import { inActiveChurchOf } from './treasury/context';
import { withBalances } from './treasury/accounts';
import { loadAccounts } from './treasury/accounts';
import { auditRowsNewestFirst } from './treasury/audit';
import { loadEntryCatalogs } from './treasury/catalogs';
import { loadFunds } from './treasury/funds';
import { loadEntries } from './treasury/ledger';
import { loadMembers } from './treasury/members';
import { loadOpenings, loadOutflows } from './treasury/outflows';

export type ChurchExportFile = { fileName: string; body: Readable };

const TRANSACTION_LIMIT = 5 * 60 * 1000;

const FORMATS: Record<CellKind, string | undefined> = {
  text: undefined,
  pesos: '"$"#,##0;-"$"#,##0',
  day: 'dd/mm/yyyy',
  moment: 'dd/mm/yyyy hh:mm',
};

const dateOnly = (date: Date) => date.toISOString().slice(0, 10);

type Rows = Iterable<Cell[]> | AsyncIterable<Cell[]>;

async function writeSheet(book: ExcelJS.stream.xlsx.WorkbookWriter, definition: SheetDefinition, rows: Rows): Promise<void> {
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

export async function churchFileName(tx: Tx, churchId: string, now = new Date()): Promise<string> {
  const { name } = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { name: true } });
  return exportFileName(name, localDate(now));
}

export async function writeChurchWorkbook(tx: Tx, churchId: string, sink: Writable): Promise<void> {
  const funds = await loadFunds(tx);
  const accounts = await loadAccounts(tx);
  const entries = await loadEntries(tx);
  const members = await loadMembers(tx);
  const outflows = await loadOutflows(tx);
  const openings = await loadOpenings(tx);
  const { ministries, lineItems } = await loadEntryCatalogs(tx);
  const { name } = await tx.church.findUniqueOrThrow({ where: { id: churchId }, select: { name: true } });

  const book = new ExcelJS.stream.xlsx.WorkbookWriter({ stream: sink, useStyles: true, useSharedStrings: false });
  book.creator = 'Alfolí';
  book.title = name;

  const libro = ledger(funds, entries, { ministries, lineItems, members, accounts });
  await writeSheet(book, LEDGER_SHEET, libro.rows.flatMap(ledgerSheetRows));
  await writeSheet(
    book,
    MEMBERS_SHEET,
    members.map((member) => memberCells({ ...member, claimSince: member.claimSince ?? null })),
  );
  const fundRows = funds.map((fund) => ({ ...fund, balance: fundLedger(fund, entries, outflows, [], openings).balance }));
  await writeSheet(book, FUNDS_SHEET, fundRows.map(fundCells));
  await writeSheet(
    book,
    MINISTRIES_SHEET,
    ministries.map((ministry) => ministryCells({ name: ministry.name, kind: ministry.kind as 'REGULAR', active: ministry.active })),
  );
  const fundName = new Map(funds.map((fund) => [fund.id, fund.name]));
  const ministryName = new Map(ministries.map((ministry) => [ministry.id, ministry.name]));
  await writeSheet(
    book,
    LINE_ITEMS_SHEET,
    lineItems.map((item) =>
      lineItemCells({
        name: item.name,
        type: item.type,
        kind: item.kind,
        ministryName: (item.ministryId && ministryName.get(item.ministryId)) || null,
        toFundName: (item.toFundId && fundName.get(item.toFundId)) || null,
        active: item.active,
      }),
    ),
  );
  await writeSheet(
    book,
    ACCOUNTS_SHEET,
    withBalances(accounts, entries, funds).map((account) => accountCells(account)),
  );
  await writeSheet(book, RECONCILIATIONS_SHEET, await reconciliationRows(tx));
  await writeSheet(book, OUTFLOWS_SHEET, await outflowRows(tx, fundName));
  await writeSheet(
    book,
    TOTALS_SHEET,
    totalsRows({
      funds: fundRows.reduce((sum, fund) => sum + fund.balance, 0n),
      outflows: outflows.reduce((sum, outflow) => sum + outflow.amount, 0n),
      book: libro.rows.reduce((sum, row) => sum + row.net, 0n),
    }),
  );
  await writeSheet(book, AUDIT_SHEET, auditRows(tx));
  await book.commit();
}

async function reconciliationRows(tx: Tx): Promise<Cell[][]> {
  const items = await tx.reconciliation.findMany({
    orderBy: [{ openedAt: 'desc' }, { id: 'asc' }],
    select: {
      title: true,
      status: true,
      fortnight: true,
      meetingDate: true,
      openedAt: true,
      closedAt: true,
      countedCash: true,
      titheTransfer: true,
      opener: { select: { name: true } },
      closer: { select: { name: true } },
      attendees: { select: { name: true }, orderBy: { name: 'asc' } },
    },
  });
  return items.map((item) =>
    reconciliationCells({
      title: item.title,
      status: item.status,
      fortnight: dateOnly(item.fortnight),
      meetingDate: dateOnly(item.meetingDate),
      openedAt: item.openedAt,
      openedBy: item.opener.name,
      closedAt: item.closedAt,
      closedBy: item.closer?.name ?? null,
      countedCash: item.countedCash ? centsFromDecimal(item.countedCash.toFixed(2)) : null,
      titheTransfer: item.titheTransfer ? centsFromDecimal(item.titheTransfer.toFixed(2)) : null,
      attendees: item.attendees.map((attendee) => attendee.name),
    }),
  );
}

async function outflowRows(tx: Tx, fundName: ReadonlyMap<string, string>): Promise<Cell[][]> {
  const items = await tx.fundEntry.findMany({
    where: { type: 'OUTFLOW' },
    orderBy: [{ date: 'desc' }, { recordedAt: 'desc' }, { id: 'asc' }],
    select: { fundId: true, date: true, concept: true, amount: true, recordedAt: true, recorder: { select: { name: true } } },
  });
  return items.map((item) =>
    outflowCells({
      fundName: fundName.get(item.fundId) ?? '',
      date: dateOnly(item.date),
      concept: item.concept,
      amount: centsFromDecimal(item.amount.toFixed(2)),
      recordedAt: item.recordedAt,
      recordedBy: item.recorder.name,
    }),
  );
}

async function* auditRows(tx: Tx): AsyncGenerator<Cell[]> {
  for await (const row of auditRowsNewestFirst(tx)) yield auditCells(row);
}

export function exportChurch(db: Db, userId: string, now = new Date()): Promise<ChurchExportFile> {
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
      async ({ tx, churchId }) => {
        const fileName = await churchFileName(tx, churchId, now);
        started = true;
        resolve({ fileName, body });
        await writeChurchWorkbook(tx, churchId, inner);
        await writeAuditLog(tx, { churchId, userId, action: 'church.exported', entity: 'Church', entityId: churchId });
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
