import { BRAND_COLOR, LOGO_GLYPH } from '@/lib/brand';
import { cn } from '@/lib/utils';

export function BrandMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      data-slot="brand-mark"
      className={cn('flex flex-none items-center justify-center overflow-hidden text-white', className)}
      style={{ backgroundColor: BRAND_COLOR }}
    >
      <svg viewBox="-420 -1080 1500 1500" className="size-full" fill="currentColor">
        <path d={LOGO_GLYPH} transform="scale(1 -1)" />
      </svg>
    </span>
  );
}
