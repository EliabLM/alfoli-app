import { differenceLabel } from '@/domain/reconciliation';
import { Badge } from '@/components/ui/badge';

export function DifferenceBadge({ difference }: { difference: bigint | null }) {
  const variant = difference === null ? 'unnoted' : difference === 0n ? 'reconciled' : difference < 0n ? 'negative' : 'pending';
  return (
    <Badge variant={variant} data-testid="difference" className="tabular-nums">
      {differenceLabel(difference)}
    </Badge>
  );
}
