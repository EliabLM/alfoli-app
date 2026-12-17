import { Ban } from 'lucide-react';
import Link from 'next/link';
import { Fragment, useId } from 'react';
import type { DistributionSheet } from '@/domain/distribution';
import type {
  LaterReversal,
  MinutesAccountLine,
  MinutesBlock,
  MinutesBlockKind,
  MinutesSheet,
} from '@/domain/minutes';
import { reversedTitle } from '@/domain/ledger';
import { formatPesos } from '@/domain/money';
import { differenceLabel } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import type { MinutesLine } from '@/server/treasury';

function SummaryLine({ label, amount, className, big = false }: { label: string; amount: bigint; className?: string; big?: boolean }) {
  return (
    <div className={cn('flex items-baseline justify-between gap-3 py-1', className)}>
      <dt className="text-[15px]">{label}</dt>
      <dd className={cn('text-right whitespace-nowrap tabular-nums', big ? 'font-serif text-2xl font-bold' : 'text-[15px]')}>
        {formatPesos(amount)}
      </dd>
    </div>
  );
}

export function MinutesSummary({ summary }: { summary: MinutesSheet['summary'] }) {
  const id = useId();
  return (
    <Card asChild className="flex flex-col gap-2 p-4">
      <section aria-labelledby={id}>
        <h2 id={id} className="font-serif text-xl font-semibold">
          Resumen de la quincena
        </h2>
        <dl>
          <SummaryLine label="Diezmos" amount={summary.tithes} />
          <SummaryLine label="Ofrendas" amount={summary.offerings} />
          <SummaryLine label="Total quincena" amount={summary.fortnight} className="mt-1 border-t border-border pt-2 font-semibold" />
          <SummaryLine label="Saldo anterior" amount={summary.previous} />
          <SummaryLine label="Total" amount={summary.total} className="mt-1 border-t-[3px] border-double border-border pt-2 font-semibold" />
          <SummaryLine label="Repartido" amount={-summary.distributed} />
          <SummaryLine label="Queda" amount={summary.left} className="font-semibold" big />
        </dl>
      </section>
    </Card>
  );
}

export const BLOCK_TITLE: Record<MinutesBlockKind, string> = {
  OPENING: 'Saldos iniciales',
  TITHES: 'Diezmos',
  OFFERINGS: 'Ofrendas',
  OTHER_INCOMES: 'Otros ingresos',
  DISTRIBUTION: 'Reparto',
  OTHER_EXPENSES: 'Otros gastos',
  TRANSFERS: 'Traslados',
  REVERSALS: 'Anulaciones',
};

const COUNTED: Record<MinutesBlockKind, [string, string]> = {
  OPENING: ['cuenta', 'cuentas'],
  TITHES: ['diezmo', 'diezmos'],
  OFFERINGS: ['ofrenda', 'ofrendas'],
  OTHER_INCOMES: ['ingreso', 'ingresos'],
  DISTRIBUTION: ['rubro', 'rubros'],
  OTHER_EXPENSES: ['gasto', 'gastos'],
  TRANSFERS: ['traslado', 'traslados'],
  REVERSALS: ['anulación', 'anulaciones'],
};

export function blockCount(block: MinutesBlock<MinutesLine>): string {
  const n = block.kind === 'OPENING' ? block.byAccount.length : block.rows.length;
  return `${n} ${COUNTED[block.kind][n === 1 ? 0 : 1]}`;
}

export function blockFoot(block: MinutesBlock<MinutesLine>, left: bigint): string | null {
  if (block.kind === 'OPENING') return 'Lo que había en cada cuenta al empezar a usar Alfolí. Entra al fondo General.';
  if (block.kind === 'DISTRIBUTION') return `Total repartido ${formatPesos(block.subtotal)} · Queda ${formatPesos(left)}`;
  if (block.kind !== 'TRANSFERS') return null;
  return block.rows.every((row) => !row.transfer?.toFundName) ? 'Entre cuentas: no cambian el total.' : 'No cambian el total.';
}

export function rowWords(
  kind: MinutesBlockKind,
  row: MinutesLine,
  before?: MinutesLine,
): { title: string; detail?: string; amount: bigint; account?: string; part?: boolean } {
  const withDate = (...parts: (string | null)[]) => [...parts, dayLabel(row.date)].filter(Boolean).join(' · ');
  switch (kind) {
    case 'TITHES':
      return { title: row.memberName ?? 'Anónimo', amount: row.net, account: row.accountName };
    case 'OFFERINGS':
      return { title: row.concept, detail: row.memberName ?? undefined, amount: row.net, account: row.accountName };
    case 'OTHER_INCOMES':
      return { title: row.concept, detail: row.fundName, amount: row.net, account: row.accountName };
    case 'DISTRIBUTION': {
      const toFund = row.transfer?.toFundName;
      if (row.distributionLine) {
        if (before?.distributionLine?.id === row.distributionLine.id) return { title: row.accountName, amount: row.amount, part: true };
        const type = toFund ? `Traslado a ${toFund}` : 'Pago';
        return { title: row.concept, detail: [row.lineItemName, type].filter(Boolean).join(' · '), amount: row.amount, account: row.accountName };
      }
      return toFund
        ? { title: toFund, detail: `Traslado al fondo ${toFund}`, amount: row.amount, account: row.accountName }
        : { title: row.concept, detail: row.lineItemName ?? undefined, amount: row.amount, account: row.accountName };
    }
    case 'OTHER_EXPENSES':
      return { title: row.concept, detail: withDate(row.ministryName, row.lineItemName), amount: row.net, account: row.accountName };
    case 'TRANSFERS':
      return row.transfer?.toFundName
        ? { title: row.concept, detail: withDate(`${row.fundName} → ${row.transfer.toFundName}`), amount: row.amount, account: row.accountName }
        : { title: row.concept, detail: withDate(`${row.accountName} → ${row.transfer?.toAccountName ?? ''}`), amount: row.amount };
    case 'REVERSALS': {
      const reason = row.reversal?.reason;
      return {
        title: `Anula «${reversedTitle(row)}»${reason ? ` (${reason})` : ''}`,
        detail: row.reverses ? `Movimiento de «${row.reverses.title}»` : undefined,
        amount: row.net === 0n ? row.amount : row.net,
        account: row.accountName,
      };
    }
    default:
      return { title: row.concept, amount: row.net, account: row.accountName };
  }
}

export function reversedWords({ takenBy }: LaterReversal): string {
  return takenBy ? `Anulado en «${takenBy.title}»` : 'Anulado · pendiente de conciliar';
}

function ReversedMark({ reversal }: { reversal: LaterReversal }) {
  const { takenBy } = reversal;
  const badge = (
    <Badge variant="pending" className="min-w-0 max-w-full gap-1 whitespace-normal [overflow-wrap:anywhere]">
      <Ban aria-hidden="true" className="size-3 flex-none" />
      {takenBy ? (
        <span className="min-w-0">
          {reversedWords(reversal)} <span className="underline">· Ver acta</span>
        </span>
      ) : (
        reversedWords(reversal)
      )}
    </Badge>
  );
  if (!takenBy) return <span className="mt-0.5">{badge}</span>;
  return (
    <Link href={`/conciliacion/${takenBy.id}`} className="inline-flex min-h-9 max-w-full items-center">
      {badge}
    </Link>
  );
}

function Row({ kind, row, before }: { kind: MinutesBlockKind; row: MinutesLine; before?: MinutesLine }) {
  const { title, detail, amount, account, part } = rowWords(kind, row, before);
  const nameless = kind === 'TITHES' && !row.memberName;
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col items-start gap-0.5">
        <span
          className={cn(
            'break-words',
            part ? 'text-[13px] text-muted-foreground' : 'text-[15px]',
            !part && (nameless ? 'font-medium italic' : 'font-semibold'),
          )}
        >
          {title}
        </span>
        {detail && <span className="max-w-full text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>}
        {row.earlier && (
          <Badge variant="info" className="mt-0.5">
            Fecha anterior · {dayLabel(row.date)}
          </Badge>
        )}
        {row.laterReversal && <ReversedMark reversal={row.laterReversal} />}
      </div>
      <div className="flex flex-none flex-col items-end gap-0.5">
        <span className="text-[15px] font-bold whitespace-nowrap tabular-nums">{formatPesos(amount)}</span>
        {account && <span className="text-[13px] whitespace-nowrap text-muted-foreground">{account}</span>}
      </div>
    </li>
  );
}

function OpeningRow({ line: { name, amount, check }, balances }: { line: MinutesAccountLine; balances: MinutesLine[] }) {
  return (
    <li className="flex items-start gap-3 py-2.5">
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-[15px] font-semibold break-words">{name}</span>
        {check && check.real !== null && (
          <span className="text-[13px] break-words text-muted-foreground">
            Plata real {formatPesos(check.real)} · {differenceLabel(check.difference)}
          </span>
        )}
        {check?.note && <span className="text-[13px] break-words text-muted-foreground">Nota: {check.note}</span>}
        {balances.map(
          (balance) =>
            balance.laterReversal && (
              <Fragment key={balance.id}>
                {balances.length > 1 && (
                  <span className="text-[13px] break-words text-muted-foreground">
                    Saldo de {balance.fundName}: {formatPesos(balance.net)}
                  </span>
                )}
                <span className="self-start">
                  <ReversedMark reversal={balance.laterReversal} />
                </span>
              </Fragment>
            ),
        )}
      </div>
      <span className="text-[15px] font-bold whitespace-nowrap tabular-nums">{formatPesos(amount)}</span>
    </li>
  );
}

function DistributionMoney({ money }: { money: DistributionSheet }) {
  const id = useId();
  const term = 'text-[15px]';
  const amount = 'text-right text-[15px] whitespace-nowrap tabular-nums';
  return (
    <div role="group" aria-labelledby={id} className="-mx-4 flex flex-col gap-2 border-t border-border px-4 py-2.5">
      <span id={id} className="sr-only">
        Lo que queda
      </span>
      <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5">
        <dt className={term}>Disponible</dt>
        <dd className={amount}>{formatPesos(money.available)}</dd>
        <dt className={term}>Total repartido</dt>
        <dd className={cn(amount, 'font-bold')}>{formatPesos(money.distributed)}</dd>
        <dt className={cn(term, 'border-t-[3px] border-double border-border pt-1.5 font-semibold')}>Queda</dt>
        <dd className="border-t-[3px] border-double border-border pt-1.5 text-right font-serif text-xl font-bold whitespace-nowrap tabular-nums">
          {formatPesos(money.left)}
        </dd>
        {money.accounts.map((account) => (
          <Fragment key={account.accountId}>
            <dt className="min-w-0 text-sm break-words text-muted-foreground">Queda en {account.name}</dt>
            <dd className="text-right text-sm whitespace-nowrap tabular-nums">{formatPesos(account.left)}</dd>
          </Fragment>
        ))}
      </dl>
      <p className="text-[13px] text-muted-foreground">Las líneas en cero no salen.</p>
    </div>
  );
}

function Block({ block, left, money }: { block: MinutesBlock<MinutesLine>; left: bigint; money?: DistributionSheet | null }) {
  const id = useId();
  const accountsId = useId();
  const opening = block.kind === 'OPENING';
  const distributionMoney = block.kind === 'DISTRIBUTION' && money ? money : null;
  const foot = distributionMoney ? null : blockFoot(block, left);
  return (
    <Card asChild className="flex flex-col px-4 pt-4">
      <section aria-labelledby={id}>
        <div data-testid="block-head" className="flex items-baseline gap-3 pb-2">
          <div className="flex min-w-0 flex-1 flex-col">
            <h2 id={id} className="font-serif text-xl font-semibold">
              {BLOCK_TITLE[block.kind]}
            </h2>
            <span className="text-[13px] text-muted-foreground">{blockCount(block)}</span>
          </div>
          <b className="text-[17px] whitespace-nowrap tabular-nums">{formatPesos(block.subtotal)}</b>
        </div>
        <ul className="divide-y divide-border border-t border-border">
          {opening
            ? block.byAccount.map((line) => (
                <OpeningRow key={line.accountId} line={line} balances={block.rows.filter((row) => row.accountId === line.accountId)} />
              ))
            : block.rows.map((row, index) => <Row key={row.id} kind={block.kind} row={row} before={block.rows[index - 1]} />)}
        </ul>
        {block.kind === 'TITHES' && block.byAccount.length > 0 && (
          <div role="group" aria-labelledby={accountsId} className="-mx-4 flex flex-col gap-1 border-t border-border bg-muted px-4 py-2.5">
            <span id={accountsId} className="text-[13px] font-semibold text-muted-foreground">
              Subtotal por cuenta
            </span>
            {block.byAccount.map((line) => (
              <div key={line.accountId} className="flex justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{line.name}</span>
                <span className="font-semibold tabular-nums">{formatPesos(line.amount)}</span>
              </div>
            ))}
          </div>
        )}
        {distributionMoney && <DistributionMoney money={distributionMoney} />}
        {foot && <p className="-mx-4 border-t border-border px-4 py-2.5 text-sm font-semibold">{foot}</p>}
        <div className="h-2" />
      </section>
    </Card>
  );
}

export function MinutesBlocks({ sheet }: { sheet: Pick<MinutesSheet<MinutesLine>, 'summary' | 'blocks'> & Partial<Pick<MinutesSheet<MinutesLine>, 'distribution'>> }) {
  return (
    <>
      {sheet.blocks.map((block) => (
        <Block key={block.kind} block={block} left={sheet.summary.left} money={sheet.distribution} />
      ))}
    </>
  );
}
