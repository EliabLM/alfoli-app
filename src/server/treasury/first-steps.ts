import type { FirstSteps } from '@/domain/first-steps';
import type { Db } from '../db';
import { asTreasurer, inChurchOf } from './context';

export type FirstStepsView = FirstSteps;

export function getFirstSteps(db: Db, userId: string): Promise<FirstStepsView | null> {
  return inChurchOf(db, userId, async () => null);
}

export function closeFirstSteps(db: Db, userId: string): Promise<void> {
  return asTreasurer(db, userId, async () => undefined);
}
