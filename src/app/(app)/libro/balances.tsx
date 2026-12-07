'use client';

import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Segmented, segmentedItemClassName } from '@/components/ui/segmented';
import { cn } from '@/lib/utils';

/** A balance already written as pesos; `negative` marks a restricted fund below zero: red, and said in words too. */
export type BalanceItem = { key: string; label: string; amount: string; negative?: boolean };

function BalanceList({ items, className }: { items: BalanceItem[]; className?: string }) {
  return (
    <ul className={cn('grid gap-2 md:gap-2.5', className)}>
      {items.map((item) => (
        <li
          key={item.key}
          className={cn(
            'flex min-w-0 flex-col gap-0.5 rounded-xl border px-3 py-2.5',
            item.negative ? 'border-destructive/30 bg-destructive-soft' : 'border-secondary bg-background',
          )}
        >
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
        </li>
      ))}
    </ul>
  );
}

/**
 * The balances of the Design: on a phone one card with the book's total and a
 * tab for the funds and another for the channels; on a desktop the funds and
 * the channels side by side, both in sight.
 */
export function Balances({
  total,
  pending,
  byFund,
  byChannel,
}: {
  total: string;
  pending: number;
  byFund: BalanceItem[];
  byChannel: BalanceItem[];
}) {
  const [tab, setTab] = useState<'funds' | 'channels'>('funds');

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
          aria-selected={tab === 'channels'}
          onClick={() => setTab('channels')}
          className={segmentedItemClassName(tab === 'channels')}
        >
          Por medio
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
        <BalanceList items={byFund} className="grid-cols-2 md:grid-cols-[repeat(auto-fill,minmax(150px,1fr))]" />
      </section>

      <section
        aria-labelledby="balance-by-channel"
        className={cn(
          'flex-col md:flex-[1_1_260px] gap-3 md:flex md:rounded-2xl md:border md:border-border md:bg-card md:p-4',
          tab === 'channels' ? 'flex' : 'hidden',
        )}
      >
        <h2 id="balance-by-channel" className="text-lg font-semibold max-md:sr-only">
          Saldos por medio
        </h2>
        <BalanceList items={byChannel} className="grid-cols-2" />
      </section>
    </div>
  );
}
