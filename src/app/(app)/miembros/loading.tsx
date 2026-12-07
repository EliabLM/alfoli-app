import { MembersSkeleton } from './members-skeleton';

/** Miembros while it loads (Design, "Cargando"). */
export default function MembersLoading() {
  return (
    <main className="mx-auto flex max-w-[1240px] flex-col gap-4 px-4 pt-4 pb-40 md:gap-5 md:px-8 md:pt-7 md:pb-12">
      <MembersSkeleton />
    </main>
  );
}
