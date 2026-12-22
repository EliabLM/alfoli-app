'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { BookOpen, Info } from 'lucide-react';
import { activeRange } from '@/domain/date-filters';
import { ledgerByDay } from '@/domain/ledger';
import { filtersToQuery, offeredFilters, readFilters, type LedgerFilters } from '@/domain/ledger-filters';
import type { Member } from '@/domain/members';
import { formatPesos } from '@/domain/money';
import { placeSaved } from '@/domain/pagination';
import { onlySet } from '@/domain/query-filters';
import { dayLabel } from '@/domain/time';
import { Alert } from '@/components/ui/alert';
import { Card } from '@/components/ui/card';
import { FilterBar, ListSection, NoResults } from '../filter-bar';
import { NotLoaded } from '../load-state';
import type { PrintOutcome } from '../print-outcome';
import { TableDownload } from '../table-download';
import { LoadMore } from '../load-more';
import { CopyTime } from '../offline/copy-time';
import { unsentMembers } from '@/domain/unsent-member';
import { useKeepLedgerCopy } from '../offline/keep-copy';
import { useNeedsConnection } from '../offline/offline-mode';
import { loadSavedLedger } from '../offline/saved-ledger';
import { unsentEntriesOf, useUnsent } from '../offline/unsent';
import { usePages, type PagesRequest } from '../use-pages';
import type { AccountOption } from './account-picker';
import { Balances, OverdrawnAccounts } from './balances';
import { EntriesByDay, EntriesTable } from './entries';
import type { FundOption } from './entry-form';
import { ledgerFilterFields, MOVEMENTS } from './filters';
import type { LedgerBook } from './load-book';
import { RangeSummaryCard } from './range-summary';
import { UnsentLedgerFigures } from './unsent-figures';
import { RecordButtons, RecordEntryProvider, RecordFirstButton } from './record-entry';
import { RECORD_TITHE_PATH } from './record-tithe-path';
import { accountOfTransferPath } from './transfer-path';

type Option = { id: string; name: string };

function useUnsentLedger(load: (request: PagesRequest) => Promise<LedgerBook>) {
  const offline = useNeedsConnection();
  const { items } = useUnsent();
  const unsent = useMemo(() => unsentEntriesOf(items), [items]);
  const waiting = useMemo(() => unsentMembers(items), [items]);
  const local = offline || unsent.length > 0;
  const fromCopy = useCallback((request: PagesRequest) => loadSavedLedger(unsent, request, waiting), [unsent, waiting]);
  return { load: local ? fromCopy : load, key: unsent.map(({ id }) => id).join(' '), entries: unsent };
}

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
  downloadable = false,
  print,
  copyTime,
}: {
  churchName: string;
  lastReconciliation: string;
  canWrite: boolean;
  initialBook: LedgerBook;
  funds: FundOption[];
  ministries: Option[];
  lineItems: Option[];
  members: Member[];
  today: string;
  incomeDate: string;
  load: (request: PagesRequest) => Promise<LedgerBook>;
  downloadable?: boolean;
  print?: (query: string) => Promise<PrintOutcome>;
  copyTime?: string;
}) {
  const params = useSearchParams();
  const pathname = usePathname();
  const asked = readFilters(params);
  const source = useUnsentLedger(load);
  const { data: book, filtering: waiting, status, reload, retry, more, moreStatus } = usePages(initialBook, source.load, filtersToQuery(asked));
  const shownWith = useRef(source.key);
  useEffect(() => {
    if (shownWith.current === source.key) return;
    shownWith.current = source.key;
    reload();
  }, [source.key, reload]);
  const [newId, setNewId] = useState<string>();
  const showSaved = (entryId?: string) => {
    setNewId(entryId);
    reload(entryId);
  };
  const screen = useMemo(
    () => ({ lastReconciliation, canWrite, funds, ministries, lineItems, members, incomeDate, downloadable }),
    [lastReconciliation, canWrite, funds, ministries, lineItems, members, incomeDate, downloadable],
  );
  useKeepLedgerCopy(book, screen);
  const { rows, total } = book.page;
  const { listed, further, shown, apartId } = placeSaved(rows, book.saved);
  const highlighted = apartId ?? newId;
  const empty = book.entryCount === 0;
  const current = status === 'ready';
  const reloading = { status, retry };

  const { options } = book;
  const filters = offeredFilters(asked, options);
  const { from, to, ...others } = filters;
  const filtering = Object.keys(onlySet({ ...others, ...activeRange({ from, to }) })).length > 0;
  const summarized = book.options.accounts.find((account) => account.id === book.filters.accountId);
  const [recordTithe] = useState(() => pathname === RECORD_TITHE_PATH);
  const [transferWith] = useState(() => accountOfTransferPath(pathname));
  useEffect(() => {
    if (pathname !== RECORD_TITHE_PATH && accountOfTransferPath(pathname) === undefined) return;
    window.history.replaceState(null, '', params.size > 0 ? `/libro?${params}` : '/libro');
  }, [params, pathname]);
  const setFilters = (next: LedgerFilters) => {
    const query = filtersToQuery(next);
    window.history.replaceState(null, '', query ? `${pathname}?${query}` : pathname);
  };
  const pickAccount = (accountId: string) => setFilters({ ...filters, accountId: filters.accountId === accountId ? undefined : accountId });

  const balance = new Map(book.byAccount.map((item) => [item.accountId, item.balance]));
  const accounts: AccountOption[] = book.accounts.map((account) => ({ ...account, balance: current ? (balance.get(account.id) ?? 0n) : null }));
  const overdrawnAccounts = book.overdrawnAccounts.flatMap((id) => {
    const account = book.accounts.find((candidate) => candidate.id === id);
    return account ? [{ name: account.name, amount: formatPesos(balance.get(id) ?? 0n) }] : [];
  });

  const clear = () => setFilters({});
  const query = filtersToQuery(filters);

  const filterBar = (besideTitle?: ReactNode) => (
    <FilterBar
      title="Movimientos"
      titleId="ledger-title"
      groupLabel="Filtros del libro"
      sheetTitle="Filtrar el libro"
      filters={ledgerFilterFields(options, filters, setFilters, today)}
      shown={shown}
      total={total}
      noun={MOVEMENTS}
      waiting={waiting}
      onClear={clear}
      besideTitle={besideTitle}
    />
  );

  const page = (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="flex min-w-0 flex-1 flex-col gap-0.5 md:flex-none md:gap-1">
          <span className="text-[13px] text-muted-foreground md:hidden">{churchName}</span>
          <h1 className="text-[28px] leading-[34px] font-semibold md:text-[32px] md:leading-10">Libro</h1>
          <p className="text-sm text-muted-foreground [overflow-wrap:anywhere]">{lastReconciliation}</p>
          {copyTime && <CopyTime label={copyTime} />}
        </div>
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
          <UnsentLedgerFigures entries={source.entries} />
          {book.summary ? (
            <RangeSummaryCard summary={book.summary} filters={book.filters} accountName={summarized?.name} />
          ) : (
            <Balances
              total={formatPesos(book.total)}
              pending={book.pendingCount}
              byAccount={book.byAccount.map((item) => ({
                key: item.accountId,
                label: item.active ? item.name : `${item.name} (desactivada)`,
                amount: formatPesos(item.balance),
                negative: item.balance < 0n,
              }))}
              accountId={filters.accountId}
              onPickAccount={pickAccount}
            />
          )}
          <ListSection titleId="ledger-title">
            {downloadable ? (
              <TableDownload href={`/libro/descargar${query ? `?${query}` : ''}`} fileName={`${churchName}-Libro.xlsx`}
                disabled={waiting || total === 0}
                print={print && (() => print(query))}
              >
                {filterBar}
              </TableDownload>
            ) : (
              filterBar()
            )}
            {copyTime && (
              <p className="flex items-start gap-1.5 px-0.5 text-[13px] leading-5 text-muted-foreground md:px-4 md:pt-3">
                <Info aria-hidden="true" className="mt-0.5 size-3.5 flex-none" />
                Sin conexión, los filtros buscan en la Copia guardada.
              </p>
            )}
            {total === 0 && !waiting ? (
              <NoResults title="Ningún movimiento coincide con los filtros." onClear={clear} />
            ) : (
              <>
                <EntriesByDay
                  days={ledgerByDay([...listed].reverse())}
                  further={further}
                  today={today}
                  canWrite={canWrite}
                  newId={highlighted}
                  accountId={book.filters.accountId}
                  query={query}
                  busy={waiting}
                />
                <EntriesTable rows={listed} further={further} canWrite={canWrite} newId={highlighted} accountId={book.filters.accountId} query={query} busy={waiting} />
              </>
            )}
            {!waiting && (
              <LoadMore
                shown={shown}
                total={total}
                noun={MOVEMENTS}
                filtered={filtering}
                status={moreStatus}
                onMore={more}
                className="md:border-t md:border-border md:px-4 md:py-4"
              />
            )}
          </ListSection>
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
    </main>
  );

  if (!canWrite) return page;
  return (
    <RecordEntryProvider funds={funds} accounts={accounts} ministries={ministries} lineItems={lineItems} members={members} today={today} incomeDate={incomeDate} titheTotals={book.titheTotals} reloading={reloading} onSaved={showSaved} transferWith={transferWith} recordTithe={recordTithe}>
      {page}
    </RecordEntryProvider>
  );
}
