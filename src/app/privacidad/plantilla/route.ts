import { authorizationTemplate, mustAcceptPrivacyNotice } from '@/domain/privacy';
import { getDb } from '@/server/db';
import { getCurrentChurch } from '@/server/current';
import { flags } from '@/server/flags';
import { acceptedPrivacyVersion } from '@/server/privacy';

export async function GET() {
  const current = await getCurrentChurch();
  if (!current?.church) return new Response('No autorizado', { status: 401 });
  const { user, church } = current;
  if ((await flags.enabledFor(getDb(), church.id)).has('legal-texts')) return new Response('No encontrado', { status: 404 });
  const accepted = await acceptedPrivacyVersion(getDb(), church.id, user.id);
  if (mustAcceptPrivacyNotice(church.role, accepted)) return new Response('Acepte primero el aviso de privacidad', { status: 403 });

  const { fileName, content } = authorizationTemplate(church.name);
  return new Response(content, {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Content-Disposition': `attachment; filename="${fileName}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
