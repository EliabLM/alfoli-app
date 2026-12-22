import type { Entry } from '@/domain/ledger';

export function UnsentLedgerFigures({ entries }: { entries: readonly Entry[] }) {
  void entries;
  return null;
}
