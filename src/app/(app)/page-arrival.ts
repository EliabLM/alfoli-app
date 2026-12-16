export const PAGE_LIMIT = 5_000;

let coming = false;
let waiters: (() => void)[] = [];

export function pageComing(): void {
  coming = true;
}

export function pageShown(): void {
  coming = false;
  const told = waiters;
  waiters = [];
  told.forEach((tell) => tell());
}

export function untilPageShown(): Promise<boolean> {
  if (!coming) return Promise.resolve(true);
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), PAGE_LIMIT);
    waiters.push(() => {
      clearTimeout(timer);
      resolve(true);
    });
  });
}
