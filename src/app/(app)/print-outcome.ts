import type { PrintedMembersSheet, PrintedSheet } from '@/domain/table-download';

export type PrintOutcome =
  | { state: 'ready'; sheet: PrintedSheet | PrintedMembersSheet }
  | { state: 'limit'; message: string }
  | { state: 'error'; message: string };
