import type { EnvelopeLegend, LegendKind } from '@/domain/envelope-legend';

export type LegendViewProps = {
  legends: Record<LegendKind, EnvelopeLegend>;
  policyUrl: string | null;
  detailsHref: string | null;
};

export function LegendView(props: LegendViewProps) {
  void props;
  return null;
}
