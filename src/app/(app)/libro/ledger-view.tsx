'use client';

import { useEffect, useState } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { BookOpen } from 'lucide-react';
import type { MoneyAccount } from '@/domain/accounts';
import { ledgerByDay, type Ledger } from '@/domain/ledger';
import { filterOptions, filterRows, filtersFromQuery, filtersToQuery, type LedgerFilters } from '@/domain/ledger-filters';
import type { Member } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import type { TitheTotals } from '@/domain/tithe-of-tithes';
import { dayLabel } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { NotLoaded } from '../load-state';
import { useReloadable } from '../use-reloadable';
import type { AccountOption } from './account-picker';
import { Balances, OverdrawnAccounts } from './balances';
import { EntriesByDay, EntriesTable, NO_MATCH } from './entries';
import type { FundOption } from './entry-form';
import { FilterPills, FilterSheet, FilterSummary } from './filters';
import { RecordButtons, RecordEntryProvider, RecordFirstButton } from './record-entry';
import { RECORD_TITHE_PATH } from './record-tithe-path';
import { FundTransferForm } from './transfer-forms';

/** The book with the restricted funds and the accounts that are below zero, every account and the totals of tithes. */
export type LedgerBook = Ledger & { overdrawn: string[]; overdrawnAccounts: string[]; accounts: MoneyAccount[]; titheTotals: TitheTotals };

type Option = { id: string; name: string };

/**
 * The book (Libro) of the Design: the balances, then the entries the most
 * recent first, as a list by day on a phone and a table on a desktop. The
 * treasurer records from here; a pastor only reads.
 *
 * The book is state of the screen: after a write it asks for the book again
 * with `load`, instead of refreshing the route, which got stuck at the loading
 * state's boundary (see ./actions.ts).
 *
 * The filters live in the address, so a reload or a shared link keeps them.
 * They narrow the list of entries; the balances are always the whole book's.
 */
export function LedgerView({
  churchName,
  lastReconciliation,
  canWrite,
  initialBook,
  funds,
  ministries,
  lineItems,
  members,
  today,
  incomeDate,
  load,
}: {
  churchName: string;
  /** What the header says about the last reconciliation. */
  lastReconciliation: string;
  canWrite: boolean;
  initialBook: LedgerBook;
  funds: FundOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  today: string;
  incomeDate: string;
  load: () => Promise<LedgerBook>;
}) {
  const { data: book, status, reload, retry } = useReloadable(initialBook, load);
  // The entry recorded last stands out until another one is, or the screen is left.
  const [newId, setNewId] = useState<string>();
  const showSaved = (entryId?: string) => {
    setNewId(entryId);
    reload();
  };
  const empty = book.rows.length === 0;
  // After a failed reload no figure shows: they are those of before the save.
  const current = status === 'ready';
  const reloading = { status, retry };

  const params = useSearchParams();
  const pathname = usePathname();
  const options = filterOptions(book.rows, book.accounts);
  const filters = filtersFromQuery(params, options);
  const filtering = Object.keys(filters).length > 0;
  // «Trasladar entre cuentas» of the catalog of accounts comes here with the
  // account in the address: it is read once and taken out, so a reload does not open it again.
  const [transferWith] = useState(() => params.get('trasladar') ?? undefined);
  // «Registrar diezmo» of the home page comes to /libro/diezmo, read and taken out the same way.
  const [recordTithe] = useState(() => pathname === RECORD_TITHE_PATH);
  useEffect(() => {
    const onTithePath = pathname === RECORD_TITHE_PATH;
    if (!params.has('trasladar') && !onTithePath) return;
    const rest = new URLSearchParams(params);
    rest.delete('trasladar');
    const path = onTithePath ? '/libro' : pathname;
    window.history.replaceState(null, '', rest.size > 0 ? `${path}?${rest}` : path);
  }, [params, pathname]);
  const shown = filterRows(book.rows, filters);
  // The whole book is already here: only the address changes, without asking the server again.
  const setFilters = (next: LedgerFilters) => {
    const query = filtersToQuery(next);
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  // Touching an account filters the book by it; touching it again shows the whole book.
  const pickAccount = (accountId: string) => setFilters({ ...filters, accountId: filters.accountId === accountId ? undefined : accountId });

  // The forms show every account with what the book says it holds; without the
  // book, no balance: it would be the one of before the save.
  const balance = new Map(book.byAccount.map((item) => [item.accountId, item.balance]));
  const accounts: AccountOption[] = book.accounts.map((account) => ({ ...account, balance: current ? (balance.get(account.id) ?? 0n) : null }));
  const overdrawnAccounts = book.overdrawnAccounts.flatMap((id) => {
    const account = book.accounts.find((candidate) => candidate.id === id);
    return account ? [{ name: account.name, amount: formatPesos(balance.get(id) ?? 0n) }] : [];
  });

  const page = (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-none md:gap-1">
          <span className="text-[13px] text-muted-foreground md:hidden">{churchName}</span>
          <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Libro</h1>
          <p className="text-sm text-muted-foreground">{lastReconciliation}</p>
        </div>
        {current && !empty && <FilterSheet options={options} filters={filters} onChange={setFilters} shown={shown.length} />}
        {canWrite && <RecordButtons bookEmpty={current && empty} />}
      </header>

      {!canWrite && (
        <Alert variant="info">Usted consulta el libro. Los movimientos los registra el tesorero.</Alert>
      )}

      {!current ? (
        <>
          <Card className="px-4">
            <NotLoaded reloading={reloading} what="los saldos" />
          </Card>
          <Card className="px-4">
            <NotLoaded reloading={reloading} what="los movimientos" detail="Lo que ya registró está guardado." />
          </Card>
        </>
      ) : empty ? (
        <Card className="mx-auto flex w-full max-w-md flex-col items-center gap-3 border-dashed px-5 py-8 text-center">
          <div className="flex size-14 items-center justify-center rounded-2xl bg-accent text-accent-foreground">
            <BookOpen aria-hidden="true" className="size-7" />
          </div>
          <h2 className="text-[22px] font-semibold">El libro está vacío</h2>
          <p className="text-[15px] leading-normal text-muted-foreground">
            {canWrite ? 'Registre el primer ingreso o gasto.' : 'Todavía no hay movimientos.'}
          </p>
          {canWrite && <div className="mt-2 w-full">{<RecordFirstButton />}</div>}
        </Card>
      ) : (
        <>
          <OverdrawnAccounts accounts={overdrawnAccounts} />
          <Balances
            total={formatPesos(book.total)}
            pending={book.rows.filter((row) => !row.reconciled).length}
            byFund={book.byFund.map((fund) => ({
              key: fund.fundId,
              label: fund.name,
              amount: formatPesos(fund.balance),
              negative: book.overdrawn.includes(fund.fundId),
            }))}
            byAccount={book.byAccount.map((item) => ({
              key: item.accountId,
              label: item.active ? item.name : `${item.name} (desactivada)`,
              amount: formatPesos(item.balance),
              negative: item.balance < 0n,
            }))}
            accountId={filters.accountId}
            onPickAccount={pickAccount}
          />
          {filtering && <FilterSummary shown={shown.length} total={book.rows.length} onClear={() => setFilters({})} />}
          {shown.length === 0 && <Card className="border-dashed px-5 py-8 text-center text-[15px] text-muted-foreground md:hidden">{NO_MATCH}</Card>}
          <EntriesByDay days={ledgerByDay(shown)} today={today} canWrite={canWrite} newId={newId} accountId={filters.accountId} />
          <EntriesTable
            rows={[...shown].reverse()}
            canWrite={canWrite}
            newId={newId}
            accountId={filters.accountId}
            filters={<FilterPills options={options} filters={filters} onChange={setFilters} />}
          />
        </>
      )}

      {book.relatedParty.rows.length > 0 && (
        <Card asChild>
          <section aria-labelledby="related-party-title" className="flex flex-col gap-2 p-4">
            <h2 id="related-party-title" className="text-lg font-semibold">
              Pagos a personas vinculadas
            </h2>
            <NotLoaded reloading={reloading} what="los pagos a personas vinculadas" />
            <p className="text-sm text-muted-foreground">Los gastos marcados como pago a una persona vinculada a la tesorería, para revisarlos aparte.</p>
            {current && (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs font-semibold tracking-[.04em] text-muted-foreground uppercase">
                    <tr className="border-b border-border">
                      <th scope="col" className="px-2 py-2.5">Fecha</th>
                      <th scope="col" className="px-2 py-2.5">Concepto</th>
                      <th scope="col" className="px-2 py-2.5 text-right">Gasto</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...book.relatedParty.rows].reverse().map((row) => (
                      <tr key={row.id} className="border-b border-border align-top">
                        <td className="px-2 py-2.5 whitespace-nowrap text-muted-foreground tabular-nums">{dayLabel(row.date)}</td>
                        <td className="px-2 py-2.5 break-words">{row.concept}</td>
                        <td className="px-2 py-2.5 text-right font-bold whitespace-nowrap tabular-nums">{formatPesos(-row.net)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot className="font-semibold">
                    <tr>
                      <th scope="row" colSpan={2} className="px-2 py-2.5 text-left">
                        Total
                      </th>
                      <td className="px-2 py-2.5 text-right whitespace-nowrap tabular-nums">{formatPesos(book.relatedParty.total)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </Card>
      )}

      {canWrite && !empty && (
        <section aria-label="Traslados">
          <FundTransferForm funds={funds} accounts={accounts} today={today} onSaved={reload} />
        </section>
      )}
    </main>
  );

  // The provider holds the panel for the whole page, so it stays open while the
  // book loads again after saving, even when the empty book's card goes away.
  if (!canWrite) return page;
  return (
    <RecordEntryProvider funds={funds} accounts={accounts} ministries={ministries} lineItems={lineItems} members={members} today={today} incomeDate={incomeDate} titheTotals={book.titheTotals} reloading={reloading} onSaved={showSaved} transferWith={transferWith} recordTithe={recordTithe}>
      {page}
    </RecordEntryProvider>
  );
}
