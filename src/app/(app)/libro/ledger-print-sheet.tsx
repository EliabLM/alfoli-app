import type { PrintedRow, PrintedSheet } from '@/domain/table-download';
import { cn } from '@/lib/utils';

export const CELL = 'border-b border-border px-1.5 py-1 align-top';
export const HEAD = 'border-b-[1.5px] border-foreground px-1.5 py-1 text-left align-bottom font-semibold';
export const AMOUNT = 'text-right whitespace-nowrap tabular-nums';

const cssText = (text: string) => JSON.stringify(text.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, ' '));

const MARGIN_BOX = 'font-size: 10.5px; color: black; font-family: Inter, system-ui, sans-serif;';

export function pageRules({ church, short }: Pick<PrintedSheet, 'church' | 'short'>): string {
  return `
@page {
  @top-left { content: ${cssText(`${short} · sigue`)}; ${MARGIN_BOX} vertical-align: bottom; padding-bottom: 3mm; }
  @bottom-left { content: ${cssText(`${church} · ${short}`)}; ${MARGIN_BOX} vertical-align: top; }
  @bottom-right { content: "Página " counter(page) " de " counter(pages); ${MARGIN_BOX} vertical-align: top; }
}
@page :first {
  @top-left { content: none; }
}
`;
}

function Concept({ row }: { row: PrintedRow }) {
  return (
    <td className={cn(CELL, '[overflow-wrap:anywhere]')}>
      <b>{row.title}</b>
      {row.detail && ` · ${row.detail}`}
      {row.mark && (
        <>
          {' '}
          <i>({row.mark})</i>
        </>
      )}
    </td>
  );
}

const LAYOUTS = {
  LEDGER: { account: true, income: 'Ingreso', expense: 'Gasto', net: 'Neto (ingresos − gastos)', amount: 'w-[78px]', balance: 'w-[84px]' },
  FUND_LEDGER: { account: false, income: 'Entra', expense: 'Sale', net: 'Neto (entra − sale)', amount: 'w-[92px]', balance: 'w-[100px]' },
} as const;

type Heading = { heading: string[]; note: string | null; notice: string };

export function SheetHeader({ sheet }: { sheet: Heading }) {
  const [churchLine, table, filters, generated] = sheet.heading;
  return (
    <header className="flex flex-col gap-[3px] border-b-2 border-foreground pb-2.5">
      <span className="text-[11px] tracking-wide uppercase">{churchLine}</span>
      <h1 className="font-serif text-2xl leading-[30px] font-semibold">{table}</h1>
      <span className="text-[13px]">
        <b>Filtros:</b> {filters.replace(/^Filtros:\s*/, '')}
      </span>
      <span>{generated}</span>
      {sheet.note && <i>{sheet.note}</i>}
      <span className="mt-1.5 self-start border border-foreground px-2 py-[3px] font-bold">{sheet.notice}</span>
    </header>
  );
}

export function LedgerPrintSheet({ sheet }: { sheet: PrintedSheet }) {
  const { balance, totals } = sheet;
  const layout = LAYOUTS[sheet.layout];
  const lead = layout.account ? 4 : 2;
  const span = lead + 2 + (balance ? 1 : 0);
  return (
    <article aria-label="Hoja impresa" data-print-sheet className="hidden bg-background text-[11.5px] leading-4 text-foreground print:block">
      <style>{pageRules(sheet)}</style>
      <SheetHeader sheet={sheet} />
      <table className="mt-3.5 w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={cn(HEAD, 'w-[70px]')}>Fecha</th>
            <th scope="col" className={HEAD}>Concepto</th>
            {layout.account && <th scope="col" className={cn(HEAD, 'w-28')}>Cuenta</th>}
            {layout.account && <th scope="col" className={cn(HEAD, 'w-[72px]')}>Estado</th>}
            <th scope="col" className={cn(HEAD, AMOUNT, layout.amount)}>{layout.income}</th>
            <th scope="col" className={cn(HEAD, AMOUNT, layout.amount)}>{layout.expense}</th>
            {balance && <th scope="col" className={cn(HEAD, AMOUNT, layout.balance)}>Saldo</th>}
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, index) => (
            <tr key={index} className="break-inside-avoid">
              <td className={CELL}>{row.date}</td>
              <Concept row={row} />
              {layout.account && <td className={cn(CELL, '[overflow-wrap:anywhere]')}>{row.account}</td>}
              {layout.account && <td className={CELL}>{row.status}</td>}
              <td className={cn(CELL, AMOUNT)}>{row.income}</td>
              <td className={cn(CELL, AMOUNT)}>{row.expense}</td>
              {balance && <td className={cn(CELL, AMOUNT)}>{row.balance}</td>}
            </tr>
          ))}
          <tr className="break-inside-avoid font-bold">
            <td colSpan={lead} className="border-t-[1.5px] border-foreground px-1.5 py-1.5">{totals.label}</td>
            <td className={cn('border-t-[1.5px] border-foreground px-1.5 py-1.5', AMOUNT)}>{totals.income}</td>
            <td className={cn('border-t-[1.5px] border-foreground px-1.5 py-1.5', AMOUNT)}>{totals.expense}</td>
            {balance && <td className="border-t-[1.5px] border-foreground px-1.5 py-1.5" />}
          </tr>
          <tr className="break-inside-avoid font-bold">
            <td colSpan={span} className="px-1.5 pt-0.5 text-right">{layout.net}: {totals.net}</td>
          </tr>
        </tbody>
      </table>
    </article>
  );
}
