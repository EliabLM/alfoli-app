import type { Metadata } from 'next';

/**
 * «Trasladar entre cuentas» of the catalog of accounts: the same book, which
 * opens the transfer from that account. It has a path of its own, not a query
 * on /libro, for the reason of ../../diezmo/page.tsx (issue 201). The account
 * goes in the path so that two of these links do not share a prefetch either.
 */
export { default } from '../../page';

export const metadata: Metadata = { title: 'Libro' };
