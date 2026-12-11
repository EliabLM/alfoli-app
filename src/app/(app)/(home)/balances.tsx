import Link from 'next/link';
import { ChevronRight } from 'lucide-react';
import type { Balances } from '@/domain/home';
import { formatPesos } from '@/domain/money';
import { cn } from '@/lib/utils';

// Saldos, the second block of the home page (Design, «Inicio · spec 181»;
// issue 183). The figures come from the domain (../../../domain/home.ts): this
// only lays them out. The treasurer and the pastors read the same.

const FOCUS = 'outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40';

const negative = (balance: bigint) => balance < 0n && 'text-destructive';

/** The fund General, highlighted, with what each account holds of it. The whole card opens the Libro. */
function General({ general: { total, byAccount } }: Pick<Balances, 'general'>) {
  return (
    <Link
      href="/libro"
      aria-label={`Fondo General ${formatPesos(total)}. Abrir el libro`}
      aria-describedby="general-accounts"
      className={cn('flex flex-col gap-2 rounded-xl bg-accent p-3', FOCUS)}
    >
      <span className="flex items-center justify-between gap-2 text-accent-foreground">
        <span className="text-sm font-semibold">Fondo General</span>
        <ChevronRight aria-hidden="true" className="size-[18px] flex-none" />
      </span>
      <b className={cn('font-serif text-[30px] leading-[34px] tabular-nums', negative(total))}>{formatPesos(total)}</b>
      <dl id="general-accounts" className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 text-sm">
        {byAccount.map(({ accountId, name, balance }) => (
          <div key={accountId} className="col-span-2 grid grid-cols-subgrid">
            <dt className="text-muted-foreground [overflow-wrap:anywhere]">{name}</dt>
            <dd className={cn('text-right font-semibold tabular-nums', negative(balance))}>{formatPesos(balance)}</dd>
          </div>
        ))}
      </dl>
    </Link>
  );
}

export function BalancesBlock({ balances: { general, funds, openingNote } }: { balances: Balances }) {
  return (
    <section aria-labelledby="balances" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="balances" className="text-xl leading-[26px] font-semibold">
          Saldos
        </h2>
        <Link
          href="/fondos"
          className={cn('inline-flex min-h-11 items-center rounded-lg text-sm font-semibold text-primary underline-offset-4 hover:underline', FOCUS)}
        >
          Ver fondos
        </Link>
      </div>

      <General general={general} />
      {openingNote && <span className="text-[13px] text-muted-foreground">{openingNote}</span>}

      {funds.length > 0 && (
        <ul className="grid grid-cols-2 gap-2">
          {funds.map(({ id, name, balance }) => (
            <li key={id} className="flex min-w-0">
              <Link
                href={`/fondos/${id}`}
                className={cn('flex min-w-0 flex-1 flex-col gap-0.5 rounded-xl border border-border bg-background px-3 py-2.5 hover:bg-accent/40', FOCUS)}
              >
                <span className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{name}</span>
                <b className={cn('font-serif text-[19px] tabular-nums [overflow-wrap:anywhere]', negative(balance))}>{formatPesos(balance)}</b>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
