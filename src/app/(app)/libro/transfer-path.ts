const PREFIX = '/libro/trasladar/';

/** Where «Trasladar entre cuentas» of the catalog of accounts goes: the book, with the transfer open from that account. */
export const transferPath = (accountId: string) => `${PREFIX}${accountId}`;

/** The account of a path made by `transferPath`; nothing on any other path. */
export const accountOfTransferPath = (pathname: string) => (pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : undefined);
