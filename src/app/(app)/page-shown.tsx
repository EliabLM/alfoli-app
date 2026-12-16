'use client';

import { useEffect } from 'react';
import { pageShown } from './page-arrival';
import { sendReports } from './save-reports';

const send = () => void sendReports();

export function PageShown({ renderedAt }: { renderedAt: number }) {
  useEffect(() => pageShown(), [renderedAt]);
  useEffect(() => {
    send();
    window.addEventListener('online', send);
    return () => window.removeEventListener('online', send);
  }, []);
  return null;
}
