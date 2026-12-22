'use client';

import type { Member } from '@/domain/members';
import type { AccountOption } from '../libro/account-picker';
import type { FundOption } from '../libro/entry-form';

export type UnsentCatalogs = { funds: FundOption[]; accounts: AccountOption[]; members: Member[] };

export function UnsentList({ funds, accounts, members }: UnsentCatalogs) {
  void funds;
  void accounts;
  void members;
  return null;
}
