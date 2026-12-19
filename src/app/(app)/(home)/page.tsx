import { BrandMark } from '@/components/brand-mark';
import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getFirstSteps, getHome } from '@/server/treasury';
import { ROLE_LABEL } from '../navigation';
import { closeFirstStepsAction } from './actions';
import { BalancesBlock } from './balances';
import { FirstStepsCard } from './first-steps-card';
import { LastMeetingBlock } from './last-meeting';
import { NextMeetingBlock } from './next-meeting';
import { TrendBlock } from './trend';

export default async function HomePage() {
  const { user, church } = await requireAppAccess();
  if (!church) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-muted-foreground">Su usuario no pertenece a ninguna iglesia. Pida acceso al tesorero.</p>
      </main>
    );
  }
  const { nextMeeting, balances, lastMeeting, trend, canWrite } = await getHome(getDb(), user.id);
  const firstSteps = await getFirstSteps(getDb(), user.id);
  const enabled = await getEnabledFlags();

  return (
    <main className="mx-auto flex max-w-[1120px] flex-col gap-3.5 px-4 pt-4 pb-6 md:gap-5 md:px-10 md:pt-8 md:pb-14">
      <header className="flex items-center gap-2.5">
        <BrandMark className="size-9 rounded-[9px] md:hidden" />
        <div className="flex min-w-0 flex-col md:gap-0.5">
          <h1 className="text-[22px] leading-7 font-semibold break-words md:text-[32px] md:leading-[38px]">{church.name}</h1>
          <span className="text-[13px] text-muted-foreground md:text-sm">
            {user.name} · {ROLE_LABEL[church.role]}
          </span>
        </div>
      </header>
      <FirstStepsCard view={firstSteps} enabled={enabled} close={closeFirstStepsAction} />
      <div className="grid items-start gap-3.5 md:grid-cols-[repeat(auto-fill,minmax(420px,1fr))] md:gap-5">
        <NextMeetingBlock nextMeeting={nextMeeting} canWrite={canWrite} />
        <BalancesBlock balances={balances} />
        {lastMeeting && <LastMeetingBlock lastMeeting={lastMeeting} />}
        {trend && <TrendBlock trend={trend} />}
      </div>
    </main>
  );
}
