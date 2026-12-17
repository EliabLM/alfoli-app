'use client';

import type { MemberHistoryPage } from '@/server/treasury';
import type { MemberFormActions } from '../member-form';

export type MemberHistoryProps = {
  history: MemberHistoryPage;
  backQuery: string;
  canWrite: boolean;
  actions: MemberFormActions;
};

export function MemberHistoryView(_props: MemberHistoryProps) {
  return null;
}
