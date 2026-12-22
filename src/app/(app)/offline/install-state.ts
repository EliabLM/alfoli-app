import { useSyncExternalStore } from 'react';
import { isIphone } from '@/domain/install';

const STANDALONE = '(display-mode: standalone)';

type IosNavigator = Navigator & { standalone?: boolean };

function subscribe(change: () => void) {
  const query = window.matchMedia?.(STANDALONE);
  query?.addEventListener('change', change);
  return () => query?.removeEventListener('change', change);
}

function runsInstalled(): boolean {
  return Boolean(window.matchMedia?.(STANDALONE).matches) || (navigator as IosNavigator).standalone === true;
}

export function useInstalled(): boolean {
  return useSyncExternalStore(subscribe, runsInstalled, () => false);
}

const noSubscription = () => () => undefined;

export function useIphone(): boolean {
  return useSyncExternalStore(
    noSubscription,
    () => isIphone(navigator.userAgent),
    () => false,
  );
}
