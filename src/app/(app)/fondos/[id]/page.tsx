import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getFundLedger } from '@/server/treasury';
import { deleteOutflowAction, editOutflowAction, recordOutflowAction } from '../actions';
import { FundLedgerView } from './fund-ledger-view';

export const metadata: Metadata = { title: 'Libro del fondo' };

/** The ledger of a set-aside fund and its outflows (issue 170); the screen is ./fund-ledger-view.tsx. */
export default async function FundLedgerPage({ params }: { params: Promise<{ id: string }> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { id } = await params;
  // The General (its ledger is the book), a retired fund or one of another church: none here.
  const book = await getFundLedger(getDb(), current.user.id, id);
  if (!book) notFound();
  return (
    <FundLedgerView
      fund={{ id: book.fund.id, name: book.fund.name, active: book.fund.active }}
      rows={book.rows}
      balance={book.balance}
      negative={book.negative}
      canWrite={current.church.role === 'TREASURER'}
      today={localDate(new Date())}
      actions={{ record: recordOutflowAction, edit: editOutflowAction, remove: deleteOutflowAction }}
    />
  );
}
