import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { queryFromPage } from '@/domain/query-filters';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getEnabledFlags } from '@/server/page-flags';
import { deleteOutflowAction, editOutflowAction, loadFundLedgerAction, recordOutflowAction } from '../actions';
import { FundLedgerView } from './fund-ledger-view';
import { loadFundBook } from './load-fund-book';
import { printFundLedgerAction } from './print-action';

export const metadata: Metadata = { title: 'Libro del fondo' };

export default async function FundLedgerPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { id } = await params;
  const [book, enabled] = await Promise.all([loadFundBook(current.user.id, id, { query: queryFromPage(await searchParams) }), getEnabledFlags()]);
  if (!book) notFound();
  return (
    <FundLedgerView
      fund={{ id: book.fund.id, name: book.fund.name, active: book.fund.active, kind: book.fund.kind }}
      initial={book}
      load={loadFundLedgerAction.bind(null, id)}
      canWrite={current.church.role === 'TREASURER'}
      today={localDate(new Date())}
      actions={{ record: recordOutflowAction, edit: editOutflowAction, remove: deleteOutflowAction }}
      downloadable={enabled.has('table-download')}
      print={printFundLedgerAction.bind(null, id)}
    />
  );
}
