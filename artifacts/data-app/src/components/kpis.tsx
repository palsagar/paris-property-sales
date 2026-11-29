import { memo, useState, type ReactNode } from "react";
import type { PropertyTypeParameter, SalesSummary } from "@workspace/api-client-react";
import { Info } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { DeltaChip } from "@/components/ui-bits";
import { eur, eurShort, sqm, num, orTooFew, sqmOrTooFew, houseShareLabel, houseShareWarning, keep, pct, tooFew } from "@/lib/fmt";
import { t } from "@/lib/i18n/messages";

/** "20 k – 3.0 M EUR": the unit once, so the range fits a card. */
const priceRange = (min: number, max: number) => keep(`${eurShort(min).replace(/ EUR$/, "")} – ${eurShort(max)}`);

// The key figures share one band: cells on one surface, parted by hairlines. They are not separate cards.
const cardCls = "bg-card min-w-0";
const bandCls = "flex flex-wrap gap-px rounded-lg border bg-border overflow-hidden";

/**
 * One of the four small cards. From 1280 px the five cards share one row: the smaller bases leave room for the
 * price range (`wide`), which stays on one line.
 */
function Small({ label, value, sub, testId, note, wide = false }: { label: string; value: string; sub: ReactNode; testId: number; note?: string | null; wide?: boolean }) {
  const isTooFew = value === tooFew();
  return (
    <article className={`${cardCls} ${wide ? "flex-[1_1_200px] xl:flex-[1_1_256px]" : "flex-[1_1_200px] xl:flex-[1_1_190px]"} p-4 sm:p-5 flex flex-col gap-1.5`} data-testid={`card-kpi-${testId}`}>
      <h3 className="text-[14px] font-medium text-muted-foreground leading-snug">{label}</h3>
      <p className={`font-display font-num text-[20px] leading-tight ${wide ? "whitespace-nowrap" : ""} ${isTooFew ? "text-muted-foreground" : ""}`} data-testid={`text-kpi-${testId}`}>{keep(value)}</p>
      <div className="text-[13px] sm:text-[14px] text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1">{sub}</div>
      {note && <p className="text-[13px] text-muted-foreground" data-testid={`text-house-share-${testId}`}>{note}</p>}
    </article>
  );
}

/**
 * A Change chip whose tooltip says how the Change is measured. A Radix tooltip opens on hover and focus but closes on
 * a tap, so a tap or a click opens it here as well; a tap elsewhere, Esc or leaving the chip closes it.
 */
function ChangeTip({ label, children, tip }: { label: string; children: ReactNode; tip: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <Tooltip open={open} onOpenChange={setOpen}>
      <TooltipTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1.5 rounded" aria-label={label}
          // preventDefault stops the Radix handlers, which close the tooltip on a press.
          onPointerDown={(e) => { if (e.pointerType !== "mouse") e.preventDefault(); }}
          onClick={(e) => { e.preventDefault(); setOpen(true); }}>
          {children}<Info className="w-3.5 h-3.5 text-muted-foreground" aria-hidden />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-[280px] text-[13px] leading-snug">{tip}</TooltipContent>
    </Tooltip>
  );
}

/**
 * The key figures of the Selection. The median price per m² leads: it is the figure Visitors compare. Beside an Area it
 * shows All Paris for the same type and Period, which the page loads with the Selection (selection-queries.ts).
 */
export const Kpis = memo(function Kpis({ s, paris, ptype, loading, fetching, error }: {
  s?: SalesSummary; paris?: SalesSummary; ptype: PropertyTypeParameter; loading: boolean; fetching: boolean; error: boolean;
}) {
  const n = s?.changeWindowMonths ?? 3;
  // A Selection of one type says nothing through its House share, and with no median there is nothing to warn about.
  const share = ptype === "all" && s?.medianPricePerSqm != null ? s.houseShare : null;
  // Said once, on the lead figure, and only when houses are at least 1% of the Sales.
  const note = share != null && Math.round(share) >= 1 ? houseShareLabel(share) : null;
  const warning = houseShareWarning(share);
  const k = t().kpis;
  if (loading || !s) {
    return (
      <div className={error ? "" : bandCls} aria-busy="true" data-testid="kpis">
        {error ? <p className="text-[14px] text-muted-foreground">{k.notLoaded}</p> : Array.from({ length: 5 }, (_, i) => (
          <div key={i} className={`${cardCls} ${i === 0 ? "flex-[2_1_360px]" : "flex-[1_1_200px]"} p-5`}><Skeleton className="h-3 w-24 mb-3" /><Skeleton className="h-8 w-32 mb-2" /><Skeleton className="h-3 w-20" /></div>
        ))}
      </div>
    );
  }
  const changeTip = (start: number | null, end: number | null, fmt: (v: number) => string, change: number | null) => (
    <ChangeTip label={k.changeLabel(change == null ? k.notAvailable : pct(change))}
      tip={<>{k.changeTip(n, start != null ? fmt(start) : k.na, end != null ? fmt(end) : k.na)}{change == null && k.noChange}</>}>
      <DeltaChip value={change} />
    </ChangeTip>
  );
  return (
    <div className={`flex flex-col gap-2 transition-opacity ${fetching ? "opacity-70" : ""}`} data-testid="kpis">
      <div className={bandCls}>
        <article className={`${cardCls} flex-[2_1_360px] xl:flex-[2_1_320px] p-4 sm:px-6 sm:py-5 flex flex-col gap-2.5`} data-testid="card-kpi-2">
          <h3 className="text-[14px] font-medium text-muted-foreground">{k.medianSqm}</h3>
          <p className={`font-display font-num text-[30px] sm:text-[36px] leading-none ${s.medianPricePerSqm == null ? "text-muted-foreground text-[24px] sm:text-[24px]" : ""}`} data-testid="text-kpi-2">
            {s.medianPricePerSqm == null ? tooFew() : <>{num(s.medianPricePerSqm)} <span className="text-[16px] font-medium text-muted-foreground">EUR/m²</span></>}
          </p>
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-muted-foreground" data-testid="chip-change-2">
            {changeTip(s.startMedianPricePerSqm, s.endMedianPricePerSqm, sqm, s.changePct)}
            <span>
              {s.startMedianPricePerSqm != null && s.endMedianPricePerSqm != null
                ? keep(k.firstLast(num(s.startMedianPricePerSqm), n, num(s.endMedianPricePerSqm)))
                : k.overPeriod}
            </span>
          </div>
          {paris && (
            <p className="mt-1 pt-2.5 border-t border-dashed text-[14px] text-muted-foreground" data-testid="text-kpi-paris">
              {k.allParis}<span className="font-num text-foreground">{sqmOrTooFew(paris.medianPricePerSqm)}</span>{paris.changePct != null && <>, <span className="font-num">{pct(paris.changePct)}</span></>}
            </p>
          )}
          {note && <p className="text-[13px] text-muted-foreground" data-testid="text-house-share-2">{note}</p>}
        </article>
        <Small testId={0} label={k.salesRecorded} value={num(s.count)} sub={s.count === 0 ? k.noSales : k.worth(eurShort(s.totalVolume))} />
        <Small testId={1} label={k.medianPrice} value={orTooFew(s.medianPrice, eur)}
          sub={<>{changeTip(s.startMedianPrice, s.endMedianPrice, eurShort, s.priceChangePct)}<span>{k.overPeriod}</span></>} />
        <Small testId={4} label={k.medianSurface} value={orTooFew(s.medianSurface, (v) => `${num(v)} m²`)} sub={k.builtSurface} />
        <Small testId={5} wide label={k.priceRange} value={s.count === 0 ? k.noSales : priceRange(s.minPrice, s.maxPrice)} sub={k.cheapestDearest} />
      </div>
      {warning && <p className="text-[14px] text-muted-foreground" data-testid="text-house-share-warning">{warning}</p>}
    </div>
  );
});
