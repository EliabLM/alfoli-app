'use client';

import { useState } from 'react';
import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

/**
 * A balance already written as pesos; `negative` marks a restricted fund or an
 * account below zero: red, and said in words too.
 */
export type BalanceItem = { key: string; label: string; amount: string; negative?: boolean };

const tileClassName = (item: BalanceItem) =>
  cn(
    'flex w-full min-w-0 flex-col gap-0.5 rounded-xl border px-3 py-2.5 text-left',
    item.negative ? 'border-destructive/30 bg-destructive-soft' : 'border-border bg-background',
  );

function TileContent({ item }: { item: BalanceItem }) {
  return (
    <>
      <span className={cn('text-[13px] break-words', item.negative ? 'text-destructive' : 'text-muted-foreground')}>
        {item.label}
        {item.negative && (
          <>
            {' · '}
            <span className="font-semibold">En negativo</span>
          </>
        )}
      </span>
      <span className={cn('font-serif text-[19px] font-bold tabular-nums', item.negative && 'text-destructive')}>{item.amount}</span>
    </>
  );
}

/** The balances of the funds, or of the accounts: then each one filters the book, and the one filtered stands out. */
function BalanceList({
  items,
  className,
  picked,
  onPick,
}: {
  items: BalanceItem[];
  className?: string;
  picked?: string;
  onPick?: (key: string) => void;
}) {
  return (
    <ul className={cn('grid gap-2 md:gap-2.5', className)}>
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0">
          {onPick ? (
            <button
              type="button"
              aria-pressed={item.key === picked}
              onClick={() => onPick(item.key)}
              className={cn(
                tileClassName(item),
                'cursor-pointer outline-none hover:border-primary/60 focus-visible:ring-[3px] focus-visible:ring-ring/40',
                item.key === picked && 'border-[1.5px] border-primary',
              )}
            >
              <TileContent item={item} />
            </button>
          ) : (
            <div className={tileClassName(item)}>
              <TileContent item={item} />
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}

/**
 * The accounts below zero, in red above the book (Design, decision 8): money
 * that went out of an account that did not hold it is usually recorded in the
 * wrong one. Nothing when there is none.
 */
export function OverdrawnAccounts({ accounts }: { accounts: { name: string; amount: string }[] }) {
  if (accounts.length === 0) return null;
  return (
    <Alert variant="destructive" role="alert">
      <b>Saldo en negativo.</b> {accounts.map((account) => `${account.name} está en ${account.amount}`).join(' · ')}. Revise si
      registró una salida en la cuenta equivocada.
    </Alert>
  );
}

/**
 * The balances of the Design: on a phone one card with the book's total and a
 * tab for the funds and another for the accounts; on a desktop the funds and
 * the accounts side by side, both in sight. Touching an account filters the
 * book by it (spec 155, decision 9).
 */
export function Balances({
  total,
  pending,
  byFund,
  byAccount,
  accountId,
  onPickAccount,
}: {
  total: string;
  pending: number;
  byFund?: BalanceItem[];
  byAccount: BalanceItem[];
  /** The account the book is filtered by, if any. */
  accountId?: string;
  onPickAccount: (accountId: string) => void;
}) {
  const [tab, setTab] = useState<'funds' | 'accounts'>('funds');

  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 md:flex-row md:flex-wrap md:gap-4 md:border-0 md:bg-transparent md:p-0">
      <div className="flex items-start justify-between gap-3 md:hidden">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted-foreground">Saldo del libro</span>
          <span className="font-serif text-[34px] leading-10 font-bold tabular-nums">{total}</span>
        </div>
        {pending > 0 && <Badge variant="pending">{pending === 1 ? '1 pendiente' : `${pending} pendientes`}</Badge>}
      </div>
      <Segmented role="tablist" aria-label="Saldos" className="md:hidden">
        <button type="button" role="tab" aria-selected={tab === 'funds'} onClick={() => setTab('funds')} className={segmentedItemClassName(tab === 'funds')}>
          Por fondo
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'accounts'}
          onClick={() => setTab('accounts')}
          className={segmentedItemClassName(tab === 'accounts')}
        >
          Por cuenta
        </button>
      </Segmented>

      <section
        aria-labelledby="balance-by-fund"
        className={cn(
          'flex-col md:flex-[3_1_520px] gap-3 md:flex md:rounded-2xl md:border md:border-border md:bg-card md:p-4',
          tab === 'funds' ? 'flex' : 'hidden',
        )}
      >
        <div className="flex items-baseline justify-between gap-3 max-md:sr-only">
          <h2 id="balance-by-fund" className="text-lg font-semibold">
            Saldos por fondo
          </h2>
          <span className="text-[13px] text-muted-foreground">
            Total <b className="text-[15px] text-foreground tabular-nums">{total}</b>
          </span>
        </div>
        <BalanceList items={byFund ?? []} className="grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]" />
      </section>

      <section
        aria-labelledby="balance-by-account"
        className={cn(
          'flex-col md:flex-[2_1_360px] gap-3 md:flex md:rounded-2xl md:border md:border-border md:bg-card md:p-4',
          tab === 'accounts' ? 'flex' : 'hidden',
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="balance-by-account" className="text-lg font-semibold max-md:sr-only">
            Saldos por cuenta
          </h2>
          <span className="text-xs text-muted-foreground max-md:sr-only">Clic para filtrar</span>
        </div>
        <BalanceList
          items={byAccount}
          picked={accountId}
          onPick={onPickAccount}
          className="grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]"
        />
      </section>
    </div>
  );
}
