'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { PasswordChange } from '@/domain/password';
import { Card } from '@/components/ui/card';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import type { PasswordAnswer } from './actions';
import { PasswordForm } from './password-form';
import { ProfileFrame } from './profile-frame';

const TOAST_MS = 4000;

/**
 * Perfil with what can be changed (Design, "Perfil · spec #79"). A laptop shows
 * the data and the forms side by side; a phone lists what can be changed under
 * the data and opens each form as a screen of its own.
 */
export function ProfileView({
  changePassword,
  children,
}: {
  changePassword: (input: PasswordChange) => Promise<PasswordAnswer>;
  /** The data of the user. */
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState(false);
  /** When it was saved, so that a second save starts its own four seconds. */
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(0), TOAST_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  return (
    <ProfileFrame screen={editing ? { title: 'Cambiar clave', onBack: () => setEditing(false) } : undefined}>
      <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-start md:gap-5">
        <div className={cn('flex flex-col gap-4 md:flex md:flex-[1_1_300px]', editing && 'hidden')}>
          {children}
          <Card asChild className="overflow-hidden md:hidden">
            <nav aria-label="Cambiar datos">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
              >
                <span className="flex flex-1 flex-col">
                  <span className="font-semibold">Cambiar clave</span>
                  <span className="text-[13px] text-muted-foreground">Clave actual, nueva y repetida</span>
                </span>
                <ChevronRight aria-hidden="true" className="size-5 text-muted-foreground" />
              </button>
            </nav>
          </Card>
        </div>
        <div className={cn('min-w-0 flex-col gap-5 md:flex md:flex-[1.4_1_380px]', editing ? 'flex' : 'hidden')}>
          <PasswordForm
            action={changePassword}
            onSaved={() => {
              setEditing(false);
              setSaved(Date.now());
            }}
          />
        </div>
      </div>
      {saved > 0 && <Toast className="md:top-6 md:right-8 md:bottom-auto md:left-auto md:mx-0">Datos actualizados</Toast>}
    </ProfileFrame>
  );
}
