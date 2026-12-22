'use client';

import { LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';
import { loadPage } from '@/lib/load-page';
import { leaveSavedCopy } from './offline/saved-copy-store';

export function useSignOut(): () => Promise<void> {
  return async function signOut() {
    await leaveSavedCopy().catch(() => undefined);
    await authClient.signOut();
    loadPage('/login');
  };
}

export function SignOutButton({ label = 'Cerrar sesión' }: { label?: string }) {
  const signOut = useSignOut();

  return (
    <Button type="button" variant="outline" size="lg" onClick={signOut}>
      <LogOut aria-hidden="true" />
      {label}
    </Button>
  );
}
