export const PAGE_LIMIT = 5_000;

export function pageComing(): void {}

export function pageShown(): void {}

export async function untilPageShown(): Promise<boolean> {
  return true;
}
