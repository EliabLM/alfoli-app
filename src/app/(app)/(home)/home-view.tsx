import type { ReactNode } from 'react';
import { BrandMark } from '@/components/brand-mark';
import type { Home } from '@/domain/home';
import { CopyTime } from '../offline/copy-time';
import { BalancesBlock } from './balances';
import { LastMeetingBlock } from './last-meeting';
import { NextMeetingBlock } from './next-meeting';
import { TrendBlock } from './trend';

export function HomeView({
  churchName,
  who,
  home: { nextMeeting, balances, lastMeeting, trend },
  canWrite,
  copyTime,
  firstSteps,
}: {
  churchName: string;
  who: string;
  home: Home;
  canWrite: boolean;
  copyTime?: string;
  firstSteps?: ReactNode;
}) {
  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-3.5 px-4 pt-4 pb-6 md:gap-5 md:px-10 md:pt-8 md:pb-14">
      <header className="flex items-center gap-2.5">
        <BrandMark className="size-9 rounded-[9px] md:hidden" />
        <div className="flex min-w-0 flex-col md:gap-0.5">
          <h1 className="text-[22px] leading-7 font-semibold break-words md:text-[32px] md:leading-[38px]">{churchName}</h1>
          <span className="text-[13px] text-muted-foreground md:text-sm">{who}</span>
          {copyTime && <CopyTime label={copyTime} />}
        </div>
      </header>
      {firstSteps}
      <div className="grid items-start gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(420px,1fr))] md:gap-5">
        <NextMeetingBlock nextMeeting={nextMeeting} canWrite={canWrite} />
        <BalancesBlock balances={balances} />
        {lastMeeting && <LastMeetingBlock lastMeeting={lastMeeting} />}
        {trend && <TrendBlock trend={trend} />}
      </div>
    </main>
  );
}
