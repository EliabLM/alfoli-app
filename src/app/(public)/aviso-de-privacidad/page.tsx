import type { Metadata } from 'next';
import { publicDocument } from '@/domain/public-documents';
import { policyLinks } from '@/domain/public-pages';
import { alfoliContact } from '@/server/legal-contact';
import { requirePublicFlagOn } from '@/server/page-flags';
import { publicBaseUrl } from '@/server/public-url';
import { PublicDocument } from '../public-document';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Aviso de privacidad' };

export default async function PublicAlfoliNoticePage() {
  await requirePublicFlagOn('public-legal-pages');
  const links = policyLinks({ baseUrl: publicBaseUrl(), publicId: null, enabled: true });
  return <PublicDocument document={publicDocument('ALFOLI', { church: null, alfoli: alfoliContact(), links })} />;
}
