import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { localDate } from '@/domain/time';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getFundLedger } from '@/server/treasury';
import { deleteOutflowAction, editOutflowAction, recordOutflowAction } from '../actions';
import { FundLedgerView } from './fund-ledger-view';

export const metadata: Metadata = { title: 'Libro del fondo' };

export default async function FundLedgerPage({ params }: { params: Promise<{ id: string }> }) {
  const current = await requireAppAccess();
  if (!current.church) redirect('/');
  const { id } = await params;
  const book = await getFundLedger(getDb(), current.user.id, id);
  if (!book) notFound();
  return (
    <FundLedgerView
      fund={{ id: book.fund.id, name: book.fund.name, active: book.fund.active }}
      initial={{ ...book, page: { rows: book.rows, total: book.rows.length, nextCursor: null }, movementCount: book.rows.length, filters: {}, query: '', revision: 0 }}
      load={() => Promise.reject(new Error('Not implemented'))}
      canWrite={current.church.role === 'TREASURER'}
      today={localDate(new Date())}
      actions={{ record: recordOutflowAction, edit: editOutflowAction, remove: deleteOutflowAction }}
    />
  );
}
