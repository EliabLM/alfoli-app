import { requireAppAccess } from '@/server/current';
import { getDb } from '@/server/db';
import { getEnabledFlags } from '@/server/page-flags';
import { getFirstSteps, getHome } from '@/server/treasury';
import { ROLE_LABEL } from '../navigation';
import { KeepHomeCopy } from '../offline/keep-copy';
import { closeFirstStepsAction } from './actions';
import { FirstStepsCard } from './first-steps-card';
import { HomeView } from './home-view';

export default async function HomePage() {
  const { user, church } = await requireAppAccess();
  if (!church) {
    return (
      <main className="mx-auto max-w-5xl px-4 py-8">
        <p className="text-muted-foreground">Su usuario no pertenece a ninguna iglesia. Pida acceso al tesorero.</p>
      </main>
    );
  }
  const { canWrite, ...home } = await getHome(getDb(), user.id);
  const firstSteps = await getFirstSteps(getDb(), user.id);
  const enabled = await getEnabledFlags();

  return (
    <>
      {enabled.has('offline-mode') && <KeepHomeCopy home={{ home, canWrite }} />}
      <HomeView
        churchName={church.name}
        who={`${user.name} · ${ROLE_LABEL[church.role]}`}
        home={home}
        canWrite={canWrite}
        firstSteps={<FirstStepsCard view={firstSteps} enabled={enabled} close={closeFirstStepsAction} />}
      />
    </>
  );
}
