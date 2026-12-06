import { requireAppAccess } from '@/server/current';

/**
 * Every page of the app lives in this group and inherits the gate: signed in,
 * and the treasurer has accepted the privacy notice. /login and /privacidad
 * stay outside so the redirects do not loop. Server actions are not covered
 * by a layout: each one that writes checks the notice itself.
 */
export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  await requireAppAccess();
  return children;
}
