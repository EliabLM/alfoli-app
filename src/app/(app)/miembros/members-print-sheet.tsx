import type { PrintedMembersSheet } from '@/domain/table-download';
import { cn } from '@/lib/utils';
import { AMOUNT, CELL, HEAD, pageRules, SheetHeader } from '../libro/ledger-print-sheet';

const TOTAL_CELL = 'border-t-[1.5px] border-foreground px-1.5 py-1.5';

export function MembersPrintSheet({ sheet }: { sheet: PrintedMembersSheet }) {
  const { totals } = sheet;
  return (
    <article aria-label="Hoja impresa" data-print-sheet className="hidden bg-background text-[11.5px] leading-4 text-foreground print:block">
      <style>{pageRules(sheet)}</style>
      <SheetHeader sheet={sheet} />
      <table className="mt-3.5 w-full table-fixed border-collapse">
        <thead>
          <tr>
            <th scope="col" className={HEAD}>Nombre</th>
            <th scope="col" className={cn(HEAD, 'w-[70px]')}>Tipo</th>
            <th scope="col" className={cn(HEAD, AMOUNT, 'w-[58px]')}>Diezmos</th>
            <th scope="col" className={cn(HEAD, 'w-[84px]')}>Último diezmo</th>
            <th scope="col" className={cn(HEAD, AMOUNT, 'w-[92px]')}>Total</th>
            <th scope="col" className={cn(HEAD, 'w-[84px]')}>Estado</th>
          </tr>
        </thead>
        <tbody>
          {sheet.rows.map((row, index) => (
            <tr key={index} className="break-inside-avoid">
              <td className={cn(CELL, '[overflow-wrap:anywhere]')}>
                <b>{row.name}</b>
                {row.mark && (
                  <>
                    {' '}
                    <i>({row.mark})</i>
                  </>
                )}
              </td>
              <td className={CELL}>{row.type}</td>
              <td className={cn(CELL, AMOUNT)}>{row.tithes}</td>
              <td className={cn(CELL, 'whitespace-nowrap tabular-nums')}>{row.lastTithe}</td>
              <td className={cn(CELL, AMOUNT)}>{row.total}</td>
              <td className={CELL}>{row.status}</td>
            </tr>
          ))}
          <tr className="break-inside-avoid font-bold">
            <td colSpan={2} className={TOTAL_CELL}>{totals.label}</td>
            <td className={cn(TOTAL_CELL, AMOUNT)}>{totals.tithes}</td>
            <td className={TOTAL_CELL} />
            <td className={cn(TOTAL_CELL, AMOUNT)}>{totals.total}</td>
            <td className={TOTAL_CELL} />
          </tr>
        </tbody>
      </table>
    </article>
  );
}
