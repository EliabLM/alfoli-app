import type { Metadata } from 'next';

/**
 * «Registrar diezmo» of the home page: the same book, which opens the form on
 * the tithes fund. It has a path of its own, not a query on /libro, because
 * Next keeps one prefetch per path: sharing it, whichever of the two links was
 * prefetched second showed no skeleton while loading (issue 198).
 */
export { default } from '../page';

export const metadata: Metadata = { title: 'Libro' };
