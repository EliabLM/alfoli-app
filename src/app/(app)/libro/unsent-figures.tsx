import { CloudOff } from 'lucide-react';
import type { Entry } from '@/domain/ledger';
import { formatPesos } from '@/domain/money';
import { unsentFigures } from '@/domain/unsent';
import { UnsentChip } from '../offline/unsent-chip';

export function UnsentLedgerFigures({ entries }: { entries: readonly Entry[] }) {
  const { income, expense } = unsentFigures(entries);
  if (income === 0n && expense === 0n) return null;
  const chips: { key: string; text: string }[] = [
    ...(income > 0n ? [{ key: 'income', text: `+${formatPesos(income)}` }] : []),
    ...(expense > 0n ? [{ key: 'expense', text: `−${formatPesos(expense)}` }] : []),
  ];
  return (
    <ul aria-label="Sin enviar" className="flex flex-wrap gap-2">
      {chips.map(({ key, text }) => (
        <li key={key}>
          <UnsentChip>
            <CloudOff aria-hidden="true" className="size-3" />
            {text} sin enviar
          </UnsentChip>
        </li>
      ))}
    </ul>
  );
}
