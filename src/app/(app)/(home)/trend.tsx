import type { Trend } from '@/domain/home';
import { formatPesos } from '@/domain/money';

// Tendencia, the last block of the home page (Design, «Inicio · spec 181»;
// issue 185): the tithes and offerings of the last meetings, stacked, one bar
// each. The bars are drawn with the figures of the domain (../../../domain/home.ts);
// no money is added up here, only scaled to a height.

/** A short total so that six of them fit a phone: «$1,5 M», «$500 mil». Rounded, for the eye only. */
function shortPesos(cents: bigint): string {
  const pesos = cents / 100n;
  if (pesos >= 1_000_000n) {
    const tenths = (pesos + 50_000n) / 100_000n;
    return `$${tenths / 10n}${tenths % 10n === 0n ? '' : `,${tenths % 10n}`} M`;
  }
  if (pesos >= 1_000n) return `$${(pesos + 500n) / 1_000n} mil`;
  return formatPesos(cents);
}

/** The share of the tallest bar, in whole percent: nothing negative is drawn. */
const percent = (part: bigint, tallest: bigint) =>
  tallest > 0n && part > 0n ? `${(part * 100n + tallest / 2n) / tallest}%` : '0%';

export function TrendBlock({ trend: { bars } }: { trend: Trend }) {
  const tallest = bars.reduce((most, { total }) => (total > most ? total : most), 0n);

  return (
    <section aria-labelledby="trend" className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 md:col-span-full">
      <div className="flex flex-col gap-0.5">
        <h2 id="trend" className="text-xl leading-[26px] font-semibold">
          Tendencia
        </h2>
        <span className="text-sm text-muted-foreground">Diezmos y ofrendas de las últimas reuniones.</span>
      </div>

      <ul aria-label="Últimas reuniones" className="flex h-[200px] items-stretch gap-1.5 md:h-[240px] md:gap-4">
        {bars.map(({ reconciliationId, label, fortnight, tithes, offerings, total }) => (
          <li
            key={reconciliationId}
            aria-label={`${fortnight}: diezmo ${formatPesos(tithes)}, ofrenda ${formatPesos(offerings)}, total ${formatPesos(total)}`}
            className="flex min-w-0 flex-1 flex-col items-center gap-1"
          >
            <span data-total className="text-xs font-semibold whitespace-nowrap tabular-nums md:text-sm">
              {shortPesos(total)}
            </span>
            {/* The column the bar grows from: the offerings sit on top of the tithes. */}
            <div aria-hidden="true" className="flex min-h-0 w-full max-w-14 flex-1 flex-col justify-end overflow-hidden rounded-t-md">
              <div data-part="offerings" style={{ height: percent(offerings, tallest) }} className="bg-primary/35" />
              <div data-part="tithes" style={{ height: percent(tithes, tallest) }} className="bg-primary" />
            </div>
            <span aria-hidden="true" className="text-xs whitespace-nowrap text-muted-foreground md:text-sm">
              {label}
            </span>
          </li>
        ))}
      </ul>

      <ul aria-label="Leyenda" className="flex gap-4 text-sm text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-primary" />
          Diezmo
        </li>
        <li className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-3 rounded-sm bg-primary/35" />
          Ofrenda
        </li>
      </ul>
    </section>
  );
}
