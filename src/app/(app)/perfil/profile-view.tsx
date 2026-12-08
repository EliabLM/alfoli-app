'use client';

import { useEffect, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import type { PasswordChange } from '@/domain/password';
import { Card } from '@/components/ui/card';
import { Toast } from '@/components/ui/toast';
import { cn } from '@/lib/utils';
import type { NameAnswer, PasswordAnswer } from './actions';
import { NameForm } from './name-form';
import { PasswordForm } from './password-form';
import { ProfileFrame } from './profile-frame';

const TOAST_MS = 4000;

/** The forms a phone opens as screens of their own, under the title of each. */
const SCREENS = { name: 'Cambiar nombre', password: 'Cambiar clave' } as const;
type Screen = keyof typeof SCREENS;

/** A row of the phone that leads to one of the forms. */
function Option({ screen, detail, onOpen }: { screen: Screen; detail: string; onOpen: (screen: Screen) => void }) {
  return (
    <button
      type="button"
      onClick={() => onOpen(screen)}
      className="flex min-h-14 w-full items-center gap-3 px-4 py-2 text-left text-[15px] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:ring-inset"
    >
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="font-semibold">{SCREENS[screen]}</span>
        <span className="text-[13px] text-muted-foreground [overflow-wrap:anywhere]">{detail}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-5 flex-none text-muted-foreground" />
    </button>
  );
}

/**
 * Perfil with what can be changed (Design, "Perfil · spec #79"). A laptop shows
 * the data and the forms side by side; a phone lists what can be changed under
 * the data and opens each form as a screen of its own.
 */
export function ProfileView({
  name,
  changeName,
  changePassword,
  children,
}: {
  name: string;
  changeName: (name: string) => Promise<NameAnswer>;
  changePassword: (input: PasswordChange) => Promise<PasswordAnswer>;
  /** The data of the user. */
  children: React.ReactNode;
}) {
  const [editing, setEditing] = useState<Screen | null>(null);
  /** When it was saved, so that a second save starts its own four seconds. */
  const [saved, setSaved] = useState(0);

  useEffect(() => {
    if (!saved) return;
    const timer = setTimeout(() => setSaved(0), TOAST_MS);
    return () => clearTimeout(timer);
  }, [saved]);

  const onSaved = () => {
    setEditing(null);
    setSaved(Date.now());
  };

  return (
    <ProfileFrame screen={editing ? { title: SCREENS[editing], onBack: () => setEditing(null) } : undefined}>
      <div className="flex flex-col gap-4 md:flex-row md:flex-wrap md:items-start md:gap-5">
        <div className={cn('flex flex-col gap-4 md:flex md:flex-[1_1_300px]', editing && 'hidden')}>
          {children}
          <Card asChild className="divide-y divide-border overflow-hidden md:hidden">
            <nav aria-label="Cambiar datos">
              <Option screen="name" detail={name} onOpen={setEditing} />
              <Option screen="password" detail="Clave actual, nueva y repetida" onOpen={setEditing} />
            </nav>
          </Card>
        </div>
        <div className={cn('min-w-0 flex-col gap-5 md:flex md:flex-[1.4_1_380px]', editing ? 'flex' : 'hidden')}>
          {/* Both stay mounted: going back must not lose what a laptop shows at once. */}
          <div className={cn('md:block', editing !== 'name' && 'hidden')}>
            <NameForm name={name} action={changeName} onSaved={onSaved} />
          </div>
          <div className={cn('md:block', editing !== 'password' && 'hidden')}>
            <PasswordForm action={changePassword} onSaved={onSaved} />
          </div>
        </div>
      </div>
      {saved > 0 && <Toast className="md:top-6 md:right-8 md:bottom-auto md:left-auto md:mx-0">Datos actualizados</Toast>}
    </ProfileFrame>
  );
}
