'use client';

import { LogOut } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { authClient } from '@/lib/auth-client';

export function useSignOut(): () => Promise<void> {
  const router = useRouter();
  return async function signOut() {
    await authClient.signOut();
    router.replace('/login');
    router.refresh();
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
