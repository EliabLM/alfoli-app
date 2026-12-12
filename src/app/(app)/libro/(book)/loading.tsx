import { LedgerSkeleton } from '../ledger-skeleton';

export default function LedgerLoading() {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-24 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <LedgerSkeleton />
    </main>
  );
}
