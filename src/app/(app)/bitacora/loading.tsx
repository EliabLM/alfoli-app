import { AuditSkeleton } from './audit-skeleton';

/** Bitácora while it loads (Design, "Cargando"). */
export default function AuditLoading() {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-2 pb-8 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <AuditSkeleton />
    </main>
  );
}
