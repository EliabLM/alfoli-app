'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

/** Closes the session and goes to the login. */
export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async function signOut() {
    await authClient.signOut();
    router.replace('/login');
    router.refresh();
  };
}

/** «Cerrar sesión» of Más on a phone. The side menu draws its own. */
export function SignOutButton() {
  const signOut = useSignOut();

  return (
    <Button type="button" variant="outline" size="lg" onClick={signOut}>
      <LogOut aria-hidden="true" />
      Cerrar sesión
    </Button>
  );
}
