import type { Metadata } from 'next';
import { Initials } from '@/components/initials';
import { Badge } from '@/components/ui/badge';
import { Card } from '@/components/ui/card';
import { requireAppAccess } from '@/server/current';
import { ROLE_LABEL } from '../navigation';
import { ProfileFrame } from './profile-frame';

export const metadata: Metadata = { title: 'Perfil' };

function Datum({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 px-4 py-3">
      <dt className="text-[13px] text-muted-foreground">{label}</dt>
      {children}
    </div>
  );
}

const VALUE = 'text-base font-semibold [overflow-wrap:anywhere]';

/** Perfil (spec #79): the signed-in user reads their own data, whatever their role. */
export default async function ProfilePage() {
  const { user, church } = await requireAppAccess();

  return (
    <ProfileFrame>
      <section aria-label="Sus datos" className="md:max-w-[420px]">
        <Card className="overflow-hidden">
          {/* The desktop heads the card with the circle; a phone already showed it in Más. */}
          <div className="hidden items-center gap-3 border-b border-border p-4 md:flex">
            <Initials name={user.name} className="size-14 text-[19px]" />
            <b className="min-w-0 font-serif text-[22px] [overflow-wrap:anywhere]">{user.name}</b>
          </div>
          <dl className="divide-y divide-border">
            <Datum label="Nombre">
              <dd className={VALUE}>{user.name}</dd>
            </Datum>
            <Datum label="Correo">
              <dd className={VALUE}>{user.email}</dd>
              <dd className="text-[13px] text-muted-foreground">Con este correo entra a Alfolí. No se puede cambiar.</dd>
            </Datum>
            {church && (
              <>
                <Datum label="Rol">
                  <dd className={VALUE}>
                    {church.role === 'PASTOR' ? <Badge variant="info">Pastor · solo consulta</Badge> : ROLE_LABEL[church.role]}
                  </dd>
                </Datum>
                <Datum label="Iglesia">
                  <dd className={VALUE}>{church.name}</dd>
                </Datum>
              </>
            )}
          </dl>
        </Card>
      </section>
    </ProfileFrame>
  );
}
