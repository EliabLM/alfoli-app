import Link from 'next/link';
import { getDb } from '@/server/db';
import { flags } from '@/server/flags';

export async function ForgotPasswordLink() {
  if (!(await flags.isPublicEnabled(getDb(), 'password-reset'))) return null;
  return (
    <Link href="/olvide-mi-clave" className="mt-4 self-center text-sm text-muted-foreground underline underline-offset-2">
      ¿Olvidó su clave?
    </Link>
  );
}
