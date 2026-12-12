'use client';

import { Alert } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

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

export function OverdrawnAccounts({ accounts }: { accounts: { name: string; amount: string }[] }) {
  if (accounts.length === 0) return null;
  return (
    <Alert variant="destructive" role="alert">
      <b>Saldo en negativo.</b> {accounts.map((account) => `${account.name} está en ${account.amount}`).join(' · ')}. Revise si
      registró una salida en la cuenta equivocada.
    </Alert>
  );
}

export function Balances({
  total,
  pending,
  byAccount,
  accountId,
  onPickAccount,
}: {
  total: string;
  pending: number;
  byAccount: BalanceItem[];
  accountId?: string;
  onPickAccount: (accountId: string) => void;
}) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 md:gap-4 md:border-0 md:bg-transparent md:p-0">
      <div className="flex items-start justify-between gap-3 md:hidden">
        <div className="flex flex-col gap-0.5">
          <span className="text-[13px] text-muted-foreground">Saldo del libro</span>
          <span className="font-serif text-[34px] leading-10 font-bold tabular-nums">{total}</span>
        </div>
        {pending > 0 && <Badge variant="pending">{pending === 1 ? '1 pendiente' : `${pending} pendientes`}</Badge>}
      </div>

      <section
        aria-labelledby="balance-by-account"
        className="flex flex-col gap-3 md:rounded-2xl md:border md:border-border md:bg-card md:p-4"
      >
        <div className="flex items-baseline justify-between gap-3">
          <h2 id="balance-by-account" className="text-lg font-semibold max-md:text-[15px]">
            Saldos por cuenta
          </h2>
          <span className="text-[13px] text-muted-foreground max-md:sr-only">
            Total <b className="text-[15px] text-foreground tabular-nums">{total}</b>
            <span className="ml-3 text-xs">Clic para filtrar</span>
          </span>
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
