import type { ReactNode } from 'react';

/** A key of the keyboard, in the help of the Design. */
function Key({ children }: { children: ReactNode }) {
  return <kbd className="rounded border border-border bg-muted px-1.5 py-px font-sans text-xs font-semibold">{children}</kbd>;
}

/** How a tithe is recorded with the keyboard, in the envelopes and in the transfers (spec 128, story 21). */
export function TitheKeysHelp() {
  return (
    <p className="hidden flex-wrap items-center gap-x-2.5 gap-y-1.5 text-[13px] text-muted-foreground md:flex">
      <span className="flex gap-1">
        <Key>↑</Key>
        <Key>↓</Key>
      </span>
      elegir (la primera opción es Diezmo anónimo) <Key>Enter</Key> pasar al monto <Key>Enter</Key> en el monto guarda y vuelve al buscador
    </p>
  );
}
