import type { Trend } from '@/domain/home';
import { formatPesos, shortPesos } from '@/domain/money';

// Tendencia, the last block of the home page (Design, «Inicio · spec 181»;
// issue 185): the tithes and offerings of the last meetings, stacked, one bar
// each. The bars are drawn with the figures of the domain (../../../domain/home.ts);
// no money is added up here, only scaled to a height.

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
            className="flex min-w-0 flex-1 flex-col items-center gap-1 overflow-hidden"
          >
            <span data-total className="max-w-full overflow-hidden text-xs font-semibold text-ellipsis whitespace-nowrap tabular-nums md:text-sm">
              {shortPesos(total)}
            </span>
            {/* The column the bar grows from: the offerings sit on top of the tithes. */}
            <div aria-hidden="true" className="flex min-h-0 w-full max-w-14 flex-1 flex-col justify-end overflow-hidden rounded-t-md">
              <div data-part="offerings" style={{ height: percent(offerings, tallest) }} className="bg-primary/35" />
              <div data-part="tithes" style={{ height: percent(tithes, tallest) }} className="bg-primary" />
            </div>
            <span aria-hidden="true" className="max-w-full overflow-hidden text-xs text-ellipsis whitespace-nowrap text-muted-foreground md:text-sm">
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
