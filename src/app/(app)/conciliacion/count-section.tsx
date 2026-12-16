'use client';

import { useEffect, type ReactNode } from 'react';
import type { CountedCash } from '@/domain/count';
import type { FortnightSummary } from '@/domain/fortnight-summary';
import { Alert } from '@/components/ui/alert';
import { cn } from '@/lib/utils';
import type { Reloading } from '../use-reloadable';
import { Block } from './block';
import { CountedCashBlock, CountedCashLine } from './counted-cash';
import { FortnightSummaryLines } from './fortnight-summary';
import { COUNT_PARTS, PartTabs, TAB_BLOCK, usePartTabs } from './part-tabs';
import { STEP_EVENT } from './reconciliation-steps';

export function CountSection({
  reconciliationId,
  countedCash,
  summary,
  realMoney,
  canWrite,
  reloading,
  onSaved,
}: {
  reconciliationId: string;
  countedCash: CountedCash;
  summary: FortnightSummary;
  realMoney: ReactNode;
  canWrite: boolean;
  reloading: Reloading;
  onSaved: () => void;
}) {
  const tabs = usePartTabs(COUNT_PARTS);
  const { select } = tabs;
  useEffect(() => {
    const onStep = (event: Event) => {
      const step = (event as CustomEvent<string>).detail;
      if (step === 'efectivo-contado') select('counted');
      if (step === 'plata-real') select('money');
    };
    window.addEventListener(STEP_EVENT, onStep);
    return () => window.removeEventListener(STEP_EVENT, onStep);
  }, [select]);
  return (
    <div ref={tabs.start} className="scroll-mt-4 space-y-5 max-md:[&_input]:scroll-mt-32">
      {!canWrite && <Alert variant="info">Usted ve el conteo en modo de solo lectura.</Alert>}
      <PartTabs tabs={tabs} label="Partes del conteo">
        {reloading.status === 'ready' && <CountedCashLine countedCash={countedCash} onClick={() => tabs.select('counted')} />}
      </PartTabs>
      <div className="space-y-5 xl:grid xl:grid-cols-[minmax(0,1fr)_22rem] xl:items-start xl:gap-x-6 xl:space-y-0">
        <div className="min-w-0 space-y-5">
          <div {...tabs.panel('counted')}>
            <Block
              title="Efectivo contado"
              hint="El total de billetes que contó en la reunión. No es la plata real de los pastores."
              className={cn(TAB_BLOCK, 'max-md:scroll-mt-36')}
              anchor="efectivo-contado"
            >
              <CountedCashBlock
                reconciliationId={reconciliationId}
                countedCash={countedCash}
                canWrite={canWrite}
                reloading={reloading}
                onSaved={onSaved}
              />
            </Block>
          </div>
          <div {...tabs.panel('money')}>{realMoney}</div>
        </div>

        <div {...tabs.panel('summary')} className={cn('min-w-0 xl:sticky xl:top-4', tabs.panel('summary').className)}>
          <Block title="Resumen de la quincena" hint="Como en la hoja. Se actualiza con cada movimiento." className={TAB_BLOCK}>
            <FortnightSummaryLines summary={summary} reloading={reloading} />
          </Block>
        </div>
      </div>
    </div>
  );
}
