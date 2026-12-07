import Link from 'next/link';
import { ChevronLeft } from 'lucide-react';

/** The arrow back of a phone screen; a laptop has the side menu instead. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      aria-label={label}
      className="-ml-3 flex size-11 items-center justify-center rounded-full outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 md:hidden"
    >
      <ChevronLeft aria-hidden="true" className="size-[22px]" />
    </Link>
  );
}
