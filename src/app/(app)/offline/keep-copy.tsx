'use client';

import { useEffect } from 'react';
import { mergeLedgerCopy } from '@/domain/saved-copy';
import type { LedgerBook } from '../libro/load-book';
import { useCopyOwner } from './offline-mode';
import { updateSavedCopy, type SavedHome, type SavedLedger, type SavedSession } from './saved-copy-store';

const ignore = () => undefined;

export function KeepSessionCopy({ session }: { session: SavedSession }) {
  const owner = useCopyOwner();
  useEffect(() => {
    if (owner) updateSavedCopy(owner, (copy) => ({ ...copy, session })).catch(ignore);
  }, [owner, session]);
  return null;
}

export function KeepHomeCopy({ home }: { home: Omit<SavedHome, 'savedAt'> }) {
  const owner = useCopyOwner();
  useEffect(() => {
    if (owner) updateSavedCopy(owner, (copy) => ({ ...copy, home: { ...home, savedAt: new Date() } })).catch(ignore);
  }, [owner, home]);
  return null;
}

export type LedgerScreen = Omit<SavedLedger, 'savedAt' | 'book'>;

export function useKeepLedgerCopy(book: LedgerBook, screen: LedgerScreen) {
  const owner = useCopyOwner();
  useEffect(() => {
    const { copy, overdrawnAccounts, accounts, titheTotals } = book;
    if (!owner || !copy) return;
    updateSavedCopy(owner, (saved) => ({
      ...saved,
      ledger: {
        ...screen,
        savedAt: new Date(),
        book: { ...mergeLedgerCopy(saved.ledger?.book, copy), overdrawnAccounts, accounts, titheTotals },
      },
    })).catch(ignore);
  }, [owner, book, screen]);
}
