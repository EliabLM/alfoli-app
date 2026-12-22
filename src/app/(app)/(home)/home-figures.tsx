'use client';

import type { Home } from '@/domain/home';
import { BalancesBlock } from './balances';
import { NextMeetingBlock } from './next-meeting';

export function HomeFigures({ nextMeeting, balances, canWrite }: Pick<Home, 'nextMeeting' | 'balances'> & { canWrite: boolean }) {
  return (
    <>
      <NextMeetingBlock nextMeeting={nextMeeting} canWrite={canWrite} />
      <BalancesBlock balances={balances} />
    </>
  );
}
