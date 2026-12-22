'use client';

import { useMemo } from 'react';
import type { Home } from '@/domain/home';
import { homeWithUnsent, unsentFigures } from '@/domain/unsent';
import { unsentEntriesOf, unsentOutflowsOf, useUnsent } from '../offline/unsent';
import { BalancesBlock } from './balances';
import { NextMeetingBlock } from './next-meeting';

export function HomeFigures({ nextMeeting, balances, canWrite }: Pick<Home, 'nextMeeting' | 'balances'> & { canWrite: boolean }) {
  const { items } = useUnsent();
  const entries = useMemo(() => unsentEntriesOf(items), [items]);
  const outflows = useMemo(() => unsentOutflowsOf(items), [items]);
  const shown = useMemo(
    () => homeWithUnsent({ nextMeeting, balances, lastMeeting: null, trend: null }, entries, [], outflows),
    [nextMeeting, balances, entries, outflows],
  );
  const unsent = useMemo(() => (entries.length + outflows.length > 0 ? unsentFigures(entries, outflows) : undefined), [entries, outflows]);
  return (
    <>
      <NextMeetingBlock nextMeeting={shown.nextMeeting} canWrite={canWrite} />
      <BalancesBlock balances={shown.balances} unsent={unsent} />
    </>
  );
}
