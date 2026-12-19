import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { publicDocument } from '@/domain/public-documents';
import { policyLinks } from '@/domain/public-pages';
import { getDb } from '@/server/db';
import { alfoliContact } from '@/server/legal-contact';
import { requirePublicFlagOn } from '@/server/page-flags';
import { readChurchPolicy } from '@/server/public-pages';
import { publicBaseUrl } from '@/server/public-url';
import { PublicDocument } from '../../public-document';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Política de tratamiento de datos personales',
  robots: { index: false, follow: false },
};

export default async function ChurchPolicyPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePublicFlagOn('public-legal-pages');
  const { id } = await params;
  const church = await readChurchPolicy(getDb(), id);
  if (!church) notFound();
  const links = policyLinks({ baseUrl: publicBaseUrl(), publicId: id, enabled: true });
  return <PublicDocument document={publicDocument('CHURCH_POLICY', { church, alfoli: alfoliContact(), links })} />;
}
