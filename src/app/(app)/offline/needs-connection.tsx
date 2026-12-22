'use client';

import { useId } from 'react';
import Link from 'next/link';
import { CloudOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { useNeedsConnection } from './offline-mode';

export const NEEDS_CONNECTION = 'Necesita conexión';

export function NeedsConnectionNote({ id, className }: { id?: string; className?: string }) {
  const offline = useNeedsConnection();
  if (!offline) return null;
  return (
    <span id={id} className={cn('flex items-center gap-1.5 text-[13px] leading-5 text-muted-foreground', className)}>
      <CloudOff aria-hidden="true" className="size-3.5 flex-none" />
      {NEEDS_CONNECTION}
    </span>
  );
}

type OnlineButtonProps = React.ComponentProps<typeof Button> & { note?: string; noteClassName?: string };

export function OnlineButton({ note, noteClassName, disabled, ...props }: OnlineButtonProps) {
  const offline = useNeedsConnection();
  const own = useId();
  if (!offline) return <Button disabled={disabled} {...props} />;
  const button = <Button {...props} onClick={undefined} disabled aria-describedby={note ?? own} />;
  if (note) return button;
  return (
    <span className={cn('inline-flex flex-col items-start gap-1', noteClassName)}>
      {button}
      <NeedsConnectionNote id={own} />
    </span>
  );
}

export function OnlineLinkButton({ href, children, ...props }: Omit<OnlineButtonProps, 'asChild'> & { href: string }) {
  const offline = useNeedsConnection();
  if (offline) return <OnlineButton {...props}>{children}</OnlineButton>;
  const { note, noteClassName, ...button } = props;
  void note;
  void noteClassName;
  return (
    <Button asChild {...button}>
      <Link href={href}>{children}</Link>
    </Button>
  );
}

export function OnlineLink({ href, children, className, dim = true, ...props }: React.ComponentProps<typeof Link> & { dim?: boolean }) {
  const offline = useNeedsConnection();
  if (!offline) {
    return (
      <Link href={href} className={className} {...props}>
        {children}
      </Link>
    );
  }
  return (
    <span aria-disabled="true" title={NEEDS_CONNECTION} className={cn(className, dim && 'cursor-not-allowed text-muted-foreground opacity-60')}>
      {children}
    </span>
  );
}
