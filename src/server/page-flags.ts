import { cache } from 'react';
import { notFound } from 'next/navigation';
import type { ChurchFlagKey, PublicFlagKey } from '@/domain/flag-registry';
import { getCurrentChurch } from './current';
import { getDb } from './db';
import { flags } from './flags';

export const getEnabledFlags = cache(async (): Promise<ReadonlySet<ChurchFlagKey>> => {
  const current = await getCurrentChurch();
  if (!current?.church) return new Set();
  return flags.enabledFor(getDb(), current.church.id);
});

export async function requireFlagOn(key: ChurchFlagKey): Promise<void> {
  if (!(await getEnabledFlags()).has(key)) notFound();
}

export async function requirePublicFlagOn(key: PublicFlagKey): Promise<void> {
  if (!(await flags.isPublicEnabled(getDb(), key))) notFound();
}
