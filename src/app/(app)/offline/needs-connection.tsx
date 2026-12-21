'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';

export function NeedsConnectionNote({ id }: { id?: string }) {
  return <span id={id} />;
}

export function OnlineButton({ note, ...props }: React.ComponentProps<typeof Button> & { note?: string }) {
  void note;
  return <Button {...props} />;
}

export function OnlineLinkButton({ href, children, ...props }: Omit<React.ComponentProps<typeof Button>, 'asChild'> & { href: string; note?: string }) {
  return (
    <Button asChild {...props}>
      <Link href={href}>{children}</Link>
    </Button>
  );
}
