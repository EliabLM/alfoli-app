'use client';

import type { ReactNode } from 'react';
import { OPENING_PARTS, PartTabs, usePartTabs } from './part-tabs';

/** The opening reconciliation: the balances and then the real money, one tab each on a phone. */
export function OpeningParts({ balances, realMoney }: { balances: ReactNode; realMoney: ReactNode }) {
  const tabs = usePartTabs(OPENING_PARTS);
  return (
    <div ref={tabs.start} className="space-y-5 max-md:[&_input]:scroll-mt-32">
      <PartTabs tabs={tabs} label="Partes de la conciliación" />
      <div {...tabs.panel('opening')}>{balances}</div>
      <div {...tabs.panel('money')}>{realMoney}</div>
    </div>
  );
}
