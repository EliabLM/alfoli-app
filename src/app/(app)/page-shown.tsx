'use client';

import { useEffect } from 'react';
import { pageShown } from './page-arrival';

export function PageShown({ renderedAt }: { renderedAt: number }) {
  useEffect(() => pageShown(), [renderedAt]);
  return null;
}
