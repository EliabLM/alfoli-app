'use client';

import type { PagesRequest } from '../use-pages';
import type { ClosedBook } from './closed-items';

export function ClosedList({
  initial,
  load,
}: {
  today: string;
  initial: ClosedBook;
  load: (request: PagesRequest) => Promise<ClosedBook>;
}) {
  return initial.revision < 0 ? <button type="button" onClick={() => load({ query: '' })} /> : null;
}
