import type { MemberSummaryPage } from '@/server/treasury';

export type MemberBook = MemberSummaryPage & { query: string };
