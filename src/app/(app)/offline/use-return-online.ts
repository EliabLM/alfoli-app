import { useEffect } from 'react';
import { reloadPage } from './reload-page';

export const HEALTH = '/api/health';

const FIRST_WAIT = 5_000;

const LONGEST_WAIT = 30_000;

const ANSWER_LIMIT = 10_000;

export const waitAfter = (failures: number) => Math.min(FIRST_WAIT * 2 ** failures, LONGEST_WAIT);

export function useReturnOnline() {
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let cycle = 0;
    let running = false;

    const stop = () => {
      cycle += 1;
      running = false;
      clearTimeout(timer);
    };

    const attempt = async (mine: number, failures: number) => {
      const healthy = await fetch(HEALTH, { cache: 'no-store', signal: AbortSignal.timeout(ANSWER_LIMIT) }).then(
        (answer) => answer.ok,
        () => false,
      );
      if (mine !== cycle) return;
      if (healthy) {
        running = false;
        reloadPage();
        return;
      }
      timer = setTimeout(() => attempt(mine, failures + 1), waitAfter(failures));
    };

    const start = (waitFirst: boolean) => {
      if (running) return;
      running = true;
      cycle += 1;
      const mine = cycle;
      if (waitFirst) timer = setTimeout(() => attempt(mine, 1), FIRST_WAIT);
      else attempt(mine, 0);
    };

    const back = () => start(false);
    if (navigator.onLine) start(true);
    window.addEventListener('online', back);
    window.addEventListener('offline', stop);
    return () => {
      window.removeEventListener('online', back);
      window.removeEventListener('offline', stop);
      stop();
    };
  }, []);
}
