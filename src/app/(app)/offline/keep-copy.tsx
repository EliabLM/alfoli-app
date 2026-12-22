'use client';

import { useEffect } from 'react';
import { mergeLedgerCopy } from '@/domain/saved-copy';
import type { LedgerBook } from '../libro/load-book';
import { useCopyOwner } from './offline-mode';
import type { ClosedBook } from '../conciliacion/closed-items';
import type { Minutes } from '@/server/treasury';
import type { Meeting } from '../conciliacion/load-meeting';
import type { FundBook } from '../fondos/[id]/load-fund-book';
import { updateSavedCopy, type SavedFund, type SavedHome, type SavedLedger, type SavedSession } from './saved-copy-store';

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

export function useKeepFundCopy(fund: SavedFund['fund'], book: FundBook, canWrite: boolean) {
  const owner = useCopyOwner();
  useEffect(() => {
    const { copy } = book;
    if (!owner || !copy) return;
    updateSavedCopy(owner, (saved) => ({
      ...saved,
      funds: { ...saved.funds, [fund.id]: { savedAt: new Date(), fund, copy, canWrite } },
    })).catch(ignore);
  }, [owner, fund, book, canWrite]);
}

export function useKeepMeetingCopy(meeting: Meeting, canWrite: boolean) {
  const owner = useCopyOwner();
  useEffect(() => {
    if (!owner || !meeting.copy) return;
    updateSavedCopy(owner, (saved) => ({ ...saved, meeting: { savedAt: new Date(), meeting, canWrite } })).catch(ignore);
  }, [owner, meeting, canWrite]);
}

export function KeepClosedCopy({ closed, minutes }: { closed: ClosedBook; minutes: Minutes | null }) {
  const owner = useCopyOwner();
  useEffect(() => {
    if (owner) updateSavedCopy(owner, (saved) => ({ ...saved, closed, minutes: minutes ? { savedAt: new Date(), minutes } : undefined })).catch(ignore);
  }, [owner, closed, minutes]);
  return null;
}
