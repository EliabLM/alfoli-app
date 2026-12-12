const PREFIX = '/libro/trasladar/';

export const transferPath = (accountId: string) => `${PREFIX}${accountId}`;

export const accountOfTransferPath = (pathname: string) => (pathname.startsWith(PREFIX) ? pathname.slice(PREFIX.length) : undefined);
