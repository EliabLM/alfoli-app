'use client';

import { useState, type ReactNode } from 'react';
import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { loadPage } from '@/lib/load-page';
import { useCopyOwner } from './offline/offline-mode';
import { leaveSavedCopy } from './offline/saved-copy-store';
import { readUnsent } from './offline/unsent-store';
import { SignOutNotice } from './sign-out-notice';

export function useSignOut(): { signOut: () => Promise<void>; notice: ReactNode } {
  const owner = useCopyOwner();
  const [unsent, setUnsent] = useState<number | null>(null);

  async function leave() {
    await leaveSavedCopy(owner).catch(() => undefined);
    await authClient.signOut();
    loadPage('/login');
  }

  async function signOut() {
    const count = owner ? (await readUnsent(owner).catch(() => [])).length : 0;
    if (count > 0) setUnsent(count);
    else await leave();
  }

  return { signOut, notice: <SignOutNotice count={unsent} onKeep={() => setUnsent(null)} onLeave={leave} /> };
}

export function SignOutButton({ label = 'Cerrar sesión' }: { label?: string }) {
  const { signOut, notice } = useSignOut();

  return (
    <>
      <Button type="button" variant="outline" size="lg" onClick={signOut}>
        <LogOut aria-hidden="true" />
        {label}
      </Button>
      {notice}
    </>
  );
}
