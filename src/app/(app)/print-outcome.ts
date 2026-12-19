import type { PrintedSheet } from '@/domain/table-download';

export type PrintOutcome = { state: 'ready'; sheet: PrintedSheet } | { state: 'limit'; message: string } | { state: 'error'; message: string };
