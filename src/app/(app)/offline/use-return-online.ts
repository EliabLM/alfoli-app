import { useEffect } from 'react';
import { reloadPage } from './reload-page';

export const HEALTH = '/api/health';

export function useReturnOnline() {
  useEffect(() => {
    const back = () =>
      fetch(HEALTH, { cache: 'no-store' }).then(
        (answer) => answer.ok && reloadPage(),
        () => undefined,
      );
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
}
