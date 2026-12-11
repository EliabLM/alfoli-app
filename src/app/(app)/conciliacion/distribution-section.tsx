'use client';

import type { OpenDistribution } from '@/server/treasury';
import type { Reloading } from '../use-reloadable';

/** The distribution (Reparto) of the open reconciliation (spec 156, issue 164). */
export function DistributionSection(_props: {
  reconciliationId: string;
  distribution: OpenDistribution;
  canWrite: boolean;
  /** Whether the reconciliation could be loaded again after the last change. */
  reloading: Reloading;
  /** How long it waits after the last change before saving. */
  saveDelay?: number;
}) {
  return null;
}
