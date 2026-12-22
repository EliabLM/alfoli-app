'use client';

import { useMemo } from 'react';
import type { Home } from '@/domain/home';
import { homeWithUnsent } from '@/domain/unsent';
import { unsentEntriesOf, useUnsent } from '../offline/unsent';
import { BalancesBlock } from './balances';
import { NextMeetingBlock } from './next-meeting';

export function HomeFigures({ nextMeeting, balances, canWrite }: Pick<Home, 'nextMeeting' | 'balances'> & { canWrite: boolean }) {
  const { items } = useUnsent();
  const shown = useMemo(
    () => homeWithUnsent({ nextMeeting, balances, lastMeeting: null, trend: null }, unsentEntriesOf(items), []),
    [nextMeeting, balances, items],
  );
  return (
    <>
      <NextMeetingBlock nextMeeting={shown.nextMeeting} canWrite={canWrite} />
      <BalancesBlock balances={shown.balances} />
    </>
  );
}
