'use client';

import { WifiOff } from 'lucide-react';
import { RetryButton } from '../retry-button';
import { ProfileFrame } from './profile-frame';

export default function ProfileError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <ProfileFrame>
      <div className="flex flex-col items-center gap-2.5 px-4 py-12 text-center md:rounded-2xl md:border md:border-border md:bg-card">
        <span className="flex size-14 items-center justify-center rounded-full bg-muted text-muted-foreground">
          <WifiOff aria-hidden="true" className="size-[26px]" />
        </span>
        <h2 className="font-sans text-[17px] font-bold">No pudimos cargar su perfil</h2>
        <p className="text-[15px] text-muted-foreground">Revise la conexión a internet e intente de nuevo.</p>
        <RetryButton reset={reset} size="lg" className="mt-1.5" />
      </div>
    </ProfileFrame>
  );
}
