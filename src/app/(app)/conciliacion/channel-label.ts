import type { Channel } from '@/domain/ledger';

/**
 * How the reconciliation names each channel. Apart from the client sections so
 * the minutes, a server page, read the object and not a client reference.
 */
export const CHANNEL_LABEL: Record<Channel, string> = { CASH: 'Efectivo', TRANSFER: 'Transferencia' };
