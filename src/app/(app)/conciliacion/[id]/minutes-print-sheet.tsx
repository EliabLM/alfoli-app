import { Fragment, useId } from 'react';
import { countedCashMessage } from '@/domain/count';
import type { DistributionSheet } from '@/domain/distribution';
import type { LaterReversal, MinutesBlock, MinutesControl, MinutesSheet } from '@/domain/minutes';
import { formatPesos } from '@/domain/money';
import { differenceLabel } from '@/domain/reconciliation';
import { dayLabel } from '@/domain/time';
import { cn } from '@/lib/utils';
import type { Minutes, MinutesLine } from '@/server/treasury';
import { ROLE_LABEL } from '../../navigation';
import { BLOCK_TITLE, blockCount, blockFoot, reversedWords, rowWords } from './minutes-sheet';

// The sheet the browser prints, as the Design (spec 175, ticket 180): letter, in
// black and white, the whole minutes in tables, places to sign by hand and the
// line of personal data. It is only on paper: on screen it is hidden.

export type MinutesPrintSheetProps = {
  churchName: string;
  title: string;
  subtitle: string;
  /** The day it is printed, as the lists write dates. */
  printedOn: string;
  minutes: Pick<Minutes, 'opening' | 'attendees' | 'sheet'>;
};

/** The places to sign: one for each of those present, and never less than these. */
const MIN_SIGNATURES = 3;

const CELL = 'border-b border-border py-[5px] align-top';
const AMOUNT = cn(CELL, 'pl-3 text-right whitespace-nowrap tabular-nums');

function Heading({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-serif text-[15px] font-semibold">
      {children}
    </h2>
  );
}

/** A part of the sheet that does not break between two pages. */
function Part({ title, children }: { title: string; children: React.ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="break-inside-avoid">
      <Heading id={id}>{title}</Heading>
      <table className="mt-1 w-full border-collapse">
        <tbody>{children}</tbody>
      </table>
    </section>
  );
}

function Summary({ summary }: { summary: MinutesSheet['summary'] }) {
  const lines: [string, bigint][] = [
    ['Diezmos', summary.tithes],
    ['Ofrendas', summary.offerings],
    ['Total quincena', summary.fortnight],
    ['Saldo anterior', summary.previous],
    ['Total', summary.total],
    // What was distributed goes out of the total.
    ['Repartido', -summary.distributed],
    ['Queda', summary.left],
  ];
  return (
    <Part title="Resumen de la quincena">
      {lines.map(([label, amount]) => (
        <tr key={label}>
          <td className={CELL}>{label}</td>
          <td className={cn(AMOUNT, 'font-semibold')}>{formatPesos(amount)}</td>
        </tr>
      ))}
    </Part>
  );
}

/** A mark of a row: on paper it goes between parentheses, in italics. */
function Mark({ children }: { children: string }) {
  return (
    <>
      {' '}
      <i>({children})</i>
    </>
  );
}

const Reversed = ({ reversal }: { reversal: LaterReversal }) => <Mark>{reversedWords(reversal)}</Mark>;

function OpeningRows({ block }: { block: MinutesBlock<MinutesLine> }) {
  return block.byAccount.map(({ accountId, name, amount, check }) => {
    // The entries that add up to the account: a reversed one is named if the account has more than one.
    const balances = block.rows.filter((row) => row.accountId === accountId);
    return (
      <tr key={accountId} className="break-inside-avoid">
        <td className={cn(CELL, 'break-words')}>
          <b>{name}</b>
          {check && check.real !== null && ` · Plata real ${formatPesos(check.real)} · ${differenceLabel(check.difference)}`}
          {check?.note && ` · Nota: ${check.note}`}
          {balances.map(
            (balance) =>
              balance.laterReversal && (
                <Fragment key={balance.id}>
                  {balances.length > 1 && ` · Saldo de ${balance.fundName}: ${formatPesos(balance.net)}`}
                  <Reversed reversal={balance.laterReversal} />
                </Fragment>
              ),
          )}
        </td>
        <td className={AMOUNT}>{formatPesos(amount)}</td>
      </tr>
    );
  });
}

function EntryRows({ block }: { block: MinutesBlock<MinutesLine> }) {
  return block.rows.map((row, index) => {
    const { title, detail, amount, account, part } = rowWords(block.kind, row, block.rows[index - 1]);
    return (
      <tr key={row.id} className="break-inside-avoid">
        <td className={cn(CELL, 'break-words')}>
          {/* A later part of a line of the distribution is only its account, in its column. */}
          {!part && <b className={cn(block.kind === 'TITHES' && !row.memberName && 'font-medium italic')}>{title}</b>}
          {detail && ` · ${detail}`}
          {row.earlier && <Mark>{`Fecha anterior · ${dayLabel(row.date)}`}</Mark>}
          {row.laterReversal && <Reversed reversal={row.laterReversal} />}
        </td>
        <td className={cn(CELL, 'w-[150px] pl-3 break-words')}>{part ? title : account}</td>
        <td className={cn(AMOUNT, 'w-[100px]')}>{formatPesos(amount)}</td>
      </tr>
    );
  });
}

function Block({ block, left, money }: { block: MinutesBlock<MinutesLine>; left: bigint; money?: DistributionSheet | null }) {
  const id = useId();
  // A closing with its distribution says what is left in each account (issue 165).
  const distributionMoney = block.kind === 'DISTRIBUTION' && money ? money : null;
  const foot = distributionMoney
    ? `Disponible ${formatPesos(distributionMoney.available)} · Total repartido ${formatPesos(distributionMoney.distributed)} · Queda ${formatPesos(distributionMoney.left)}`
    : blockFoot(block, left);
  return (
    <section aria-labelledby={id} className="break-inside-avoid">
      <div data-testid="print-block-head" className="flex items-baseline justify-between gap-3 border-b border-foreground pb-[3px]">
        <div>
          <h2 id={id} className="inline font-serif text-[15px] font-semibold">
            {BLOCK_TITLE[block.kind]}
          </h2>
          <span className="text-[11px]"> · {blockCount(block)}</span>
        </div>
        <b className="whitespace-nowrap tabular-nums">{formatPesos(block.subtotal)}</b>
      </div>
      <table className="w-full border-collapse">
        <tbody>{block.kind === 'OPENING' ? <OpeningRows block={block} /> : <EntryRows block={block} />}</tbody>
      </table>
      {block.kind === 'TITHES' && block.byAccount.length > 0 && (
        <p className="mt-1">
          Por cuenta:{' '}
          {block.byAccount.map((line) => (
            <span key={line.accountId} className="mr-3.5">
              {line.name} <b className="tabular-nums">{formatPesos(line.amount)}</b>
            </span>
          ))}
        </p>
      )}
      {foot && <p className="mt-1 font-semibold">{foot}</p>}
      {distributionMoney && (
        <p className="mt-0.5">
          {distributionMoney.accounts.map((account) => `Queda en ${account.name} ${formatPesos(account.left)}`).join(' · ')}
        </p>
      )}
    </section>
  );
}

function Control({ control: { accounts, countedCash } }: { control: MinutesControl }) {
  const id = useId();
  const head = cn(CELL, 'font-semibold');
  return (
    <section aria-labelledby={id} className="break-inside-avoid">
      <div className="border-b border-foreground pb-[3px]">
        <Heading id={id}>Control</Heading>
      </div>
      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={cn(head, 'text-left')}>Cuenta</th>
            <th className={cn(head, 'pl-3 text-right')}>Según el libro</th>
            <th className={cn(head, 'pl-3 text-right')}>Plata real</th>
            <th className={cn(head, 'pl-3 text-right')}>Diferencia</th>
          </tr>
        </thead>
        <tbody>
          {accounts.map((line) => (
            <tr key={line.accountId} className="break-inside-avoid">
              <td className={cn(CELL, 'break-words')}>
                {line.name}
                {line.note && <i className="block">Nota: {line.note}</i>}
              </td>
              <td className={AMOUNT}>{formatPesos(line.expected)}</td>
              <td className={AMOUNT}>{line.real === null ? 'Sin anotar' : formatPesos(line.real)}</td>
              <td className={cn(AMOUNT, 'font-semibold')}>{differenceLabel(line.difference)}</td>
            </tr>
          ))}
          {countedCash && (
            <tr className="break-inside-avoid">
              <td className={CELL}>Efectivo contado</td>
              <td className={AMOUNT}>{formatPesos(countedCash.registered)}</td>
              <td className={AMOUNT}>{formatPesos(countedCash.counted!)}</td>
              <td className={cn(AMOUNT, 'font-semibold')}>{countedCashMessage(countedCash).title}</td>
            </tr>
          )}
        </tbody>
      </table>
    </section>
  );
}

export function MinutesPrintSheet({ churchName, title, subtitle, printedOn, minutes }: MinutesPrintSheetProps) {
  const { opening, attendees, sheet } = minutes;
  const signatures = Array.from({ length: Math.max(MIN_SIGNATURES, attendees.length) }, (_, i) => attendees[i]);
  return (
    <article aria-label="Hoja de impresión" className="hidden flex-col gap-[18px] bg-background text-xs leading-[17px] text-foreground print:flex">
      <header className="flex flex-col gap-0.5 border-b-2 border-foreground pb-2.5">
        <span className="text-[11px] tracking-wide uppercase">{churchName}</span>
        <h1 className="font-serif text-2xl leading-[30px] font-bold break-words">{title}</h1>
        <span>{subtitle}</span>
      </header>

      <div className="grid grid-cols-2 items-start gap-7">
        {!opening && <Summary summary={sheet.summary} />}
        <Part title="Presentes">
          {attendees.map((person) => (
            <tr key={person.userId}>
              <td className={cn(CELL, 'break-words')}>{person.name}</td>
              <td className={cn(CELL, 'pl-3 text-right')}>{ROLE_LABEL[person.role]}</td>
            </tr>
          ))}
        </Part>
      </div>

      {sheet.blocks.length === 0 ? (
        <p>Esta conciliación no se llevó movimientos.</p>
      ) : (
        sheet.blocks.map((block) => <Block key={block.kind} block={block} left={sheet.summary.left} money={sheet.distribution} />)
      )}

      {sheet.control && <Control control={sheet.control} />}

      <section aria-label="Firmas" className="break-inside-avoid pt-11">
        <ul className="grid grid-cols-3 gap-x-7 gap-y-11">
          {signatures.map((person, i) => (
            <li key={person?.userId ?? i} className="flex flex-col border-t border-foreground pt-1">
              <span>Firma</span>
              <span className="mt-[22px] border-t border-foreground pt-1">Nombre · {person ? ROLE_LABEL[person.role] : 'cargo'}</span>
            </li>
          ))}
        </ul>
      </section>

      <footer className="flex justify-between gap-4 border-t border-foreground pt-1.5 text-[11px]">
        <b>Documento interno de la iglesia: contiene datos personales.</b>
        <span>
          {churchName} · impresa el {printedOn}
        </span>
      </footer>
    </article>
  );
}
