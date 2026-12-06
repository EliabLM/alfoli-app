import { authorizationTemplate, mustAcceptPrivacyNotice } from '@/domain/privacy';
import { getDb } from '@/server/db';
import { getCurrentChurch } from '@/server/current';
import { acceptedPrivacyVersion } from '@/server/privacy';

/** Downloads the authorization template for members to sign (spec #1, story 7). */
export async function GET() {
  const current = await getCurrentChurch();
  if (!current?.church) return new Response('No autorizado', { status: 401 });
  const { user, church } = current;
  const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
  if (mustAcceptPrivacyNotice(church.role, accepted)) return new Response('Acepta primero el aviso de privacidad', { status: 403 });

  const { fileName, content } = authorizationTemplate(church.name);
  return new Response(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
