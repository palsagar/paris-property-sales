import { memo, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { PropertyTypeParameter, Street, YearRange } from "@workspace/api-client-react";
import { CalendarDays, Loader2, MapPin, SlidersHorizontal, X } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { TimeControl } from "@/components/time-control";
import { AreaPicker, type CommuneMeta, type QMeta } from "@/components/area-picker";
import { FieldButton, Segmented, iconBtnCls, outlineBtnCls, primaryBtnCls } from "@/components/ui-bits";
import { arrLabel, monthsBefore, num, rangeLabel } from "@/lib/fmt";
import { DEPARTMENT_NAMES, type Area } from "@/lib/areas";
import { useRequestedView } from "@/lib/shown-view";
import { track, typeName } from "@/lib/analytics";
import type { ViewState } from "@/lib/view-state";
import { t } from "@/lib/i18n/messages";
import { getLang } from "@/lib/i18n/language";
import { streetName } from "@/lib/street";

const types = (): [PropertyTypeParameter, string][] => (["all", "Appartement", "Maison"] as const).map((v) => [v, t().types[v]]);

/** The name of any Area, from the names the page already has. */
export function areaLabel(a: Area, qById: Map<string, QMeta>, communes: CommuneMeta[]): string {
  switch (a.kind) {
    case "paris": return t().fmt.allParis;
    case "arr": return `${arrLabel(a.arr)} arrondissement`;
    case "q": return qById.get(a.id)?.name ?? "Quartier";
    case "commune": return communes.find((c) => c.id === a.id)?.name ?? "Commune";
    case "department": return DEPARTMENT_NAMES[a.id];
  }
}

/** The Period in words: a preset's name when it is one, else its months. */
export function periodLabel(from: string | undefined, to: string | undefined, datasetFrom: string, datasetTo: string, years: YearRange[], short = false): string {
  const s = t().selection;
  if (!from && !to) return short ? s.allDates : `${s.allDates} · ${rangeLabel(datasetFrom, datasetTo)}`;
  const year = years.find((y) => y.from === from && y.to === to);
  if (year) return year.label;
  if (from === monthsBefore(datasetTo, 11) && to === datasetTo) return short ? s.last12 : `${s.last12} · ${rangeLabel(from, to)}`;
  return rangeLabel(from ?? datasetFrom, to ?? datasetTo);
}

/**
 * The Selection bar: Area, property type and Period, pinned to the top of the screen at every width. It reads the
 * requested view, so a choice shows at once, while the panels below keep the shown view until its data has loaded.
 * On a laptop, Area and Period open popovers. On a phone, one button opens a sheet with all three.
 */
export const SelectionBar = memo(function SelectionBar({ chartView, datasetFrom, datasetTo, years, isDark, quartiers, communes, qById, arrNames, count, onSelectStreet }: {
  chartView: Pick<ViewState, "ptype" | "area">; datasetFrom: string; datasetTo: string; years: YearRange[]; isDark: boolean;
  quartiers: QMeta[]; communes: CommuneMeta[]; qById: Map<string, QMeta>; arrNames: Map<number, string>;
  /** Sales in the shown Selection, once loaded. */
  count?: number;
  onSelectStreet: (s: Street) => void;
}) {
  const { view, patch, selectArea, updating, failed } = useRequestedView();
  const { ptype, area, from, to, street } = view;
  const [areaOpen, setAreaOpen] = useState(false);
  const [periodOpen, setPeriodOpen] = useState(false);
  const [sheetOpen, setSheetOpen] = useState(false);
  // When the picker closes, the focus returns to its button without a scroll. A scroll there would stop the move to
  // the map that follows a chosen Street. The bar stays at the top of the screen, so the button is always in view.
  const areaButton = useRef<HTMLButtonElement>(null), sheetButton = useRef<HTMLButtonElement>(null);
  const focusInPlace = (button: { current: HTMLButtonElement | null }) => (e: Event) => { e.preventDefault(); button.current?.focus({ preventScroll: true }); };
  const selArr = area.kind === "arr" ? area.arr : area.kind === "q" ? qById.get(area.id)?.arr : undefined;
  const areaName = areaLabel(area, qById, communes);
  const name = street ? `${areaName} · ${streetName(street)}` : areaName;
  const period = periodLabel(from, to, datasetFrom, datasetTo, years);
  const tx = t();
  const TYPES = types();
  const typeText = tx.types[ptype];
  const setType = (v: PropertyTypeParameter) => { if (v !== ptype) track("select-property-type", { type: typeName(v) }); patch({ ptype: v }); };
  const setPeriod = (f?: string, t?: string) => patch({ from: f, to: t });
  const status = updating ? tx.selection.updating : count != null ? tx.sales(num(count), count) : "";

  // The page keeps a focused control or an anchor target clear of the bar (index.css), so it needs the bar's real
  // height: one or two rows, and the offline notice.
  const barRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const root = document.documentElement;
    const ro = new ResizeObserver(() => root.style.setProperty("--selection-bar-h", `${el.offsetHeight}px`));
    ro.observe(el);
    return () => { ro.disconnect(); root.style.removeProperty("--selection-bar-h"); };
  }, []);

  // Radix hides the page behind the sheet from screen readers, except the paths to its live regions, which here cover
  // most of the page. The sheet sits outside #root, so making #root inert hides all of it.
  useEffect(() => {
    const root = document.getElementById("root");
    if (!sheetOpen || !root) return;
    root.inert = true;
    return () => { root.inert = false; };
  }, [sheetOpen]);

  return (
    // On a short screen (a phone on its side, or a page zoomed to 400%) the bar scrolls away, so it never covers a third of it.
    <section ref={barRef} aria-label={tx.selection.region} className="sticky [@media(max-height:500px)]:static top-0 z-30 -mx-4 md:-mx-8 bg-background border-y print:hidden" data-testid="selection-bar">
      {/* Laptop and tablet */}
      <div className="hidden md:flex flex-wrap items-center gap-x-3 gap-y-2 px-8 py-2.5">
        <Popover open={areaOpen} onOpenChange={setAreaOpen}>
          <PopoverTrigger asChild>
            {/* With a Street, the button takes the room left on its line, up to the width of its value. */}
            <FieldButton icon={<MapPin className="w-[18px] h-[18px]" />} label={tx.selection.area} value={name} title={name} ref={areaButton} data-testid="button-area" aria-haspopup="dialog"
              className={street ? "grow basis-[min(300px,32vw)] min-w-[min(300px,32vw)] max-w-max" : "w-[min(300px,32vw)]"} />
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={8} className="w-[440px] p-4 rounded-lg data-[state=closed]:animate-none" aria-label={tx.selection.chooseArea} onCloseAutoFocus={focusInPlace(areaButton)}>
            <AreaPicker quartiers={quartiers} communes={communes} arrNames={arrNames} area={area} selArr={selArr} street={street} autoFocus
              onSelect={(a, via) => { selectArea(a, via); setAreaOpen(false); }} onSelectStreet={(s) => { onSelectStreet(s); setAreaOpen(false); }} />
          </PopoverContent>
        </Popover>
        <Segmented label={tx.selection.propertyType} testId="filter-type" value={ptype} onChange={setType} options={TYPES} className="h-[52px] items-center px-1" />
        <Popover open={periodOpen} onOpenChange={setPeriodOpen}>
          <PopoverTrigger asChild>
            <FieldButton icon={<CalendarDays className="w-[18px] h-[18px]" />} label={tx.selection.period} className="w-[min(340px,34vw)]" data-testid="button-period" aria-haspopup="dialog"
              // The French long label ("Toutes les dates · juil. 2021 – juin 2026") does not fit the button, so French keeps the short one.
              value={getLang() === "fr" ? periodLabel(from, to, datasetFrom, datasetTo, years, true)
                : <><span className="hidden xl:inline">{period}</span><span className="xl:hidden">{periodLabel(from, to, datasetFrom, datasetTo, years, true)}</span></>} />
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={8} className="w-[540px] max-w-[calc(100vw-32px)] p-4 rounded-lg" aria-label={tx.selection.choosePeriod}>
            <TimeControl chartView={chartView} from={from} to={to} datasetFrom={datasetFrom} datasetTo={datasetTo} years={years}
              onChange={setPeriod} isDark={isDark} status={status} />
          </PopoverContent>
        </Popover>
        <p role="status" aria-live="polite" className="ml-auto flex items-center gap-2 text-[14px] text-muted-foreground">
          {updating ? <span className="updating-label inline-flex items-center gap-2" data-testid="text-updating"><Loader2 className="w-4 h-4 animate-spin text-primary" aria-hidden />{tx.selection.updating}</span>
            : count != null ? <><span className="font-num font-medium text-foreground">{num(count)}</span>{tx.selection.inSelection}</> : null}
        </p>
      </div>

      {/* Phone */}
      <div className="md:hidden px-4 py-2">
        {/* autoFocus: vaul leaves the focus on the trigger by default, so the sheet would not trap Tab or hear Esc. */}
        <Drawer open={sheetOpen} onOpenChange={setSheetOpen} shouldScaleBackground={false} autoFocus>
          <DrawerTrigger asChild>
            <button type="button" ref={sheetButton} className="w-full min-h-14 flex items-center gap-3 pl-3.5 pr-2 py-1.5 rounded-lg border border-control bg-card text-left" data-testid="button-selection" aria-haspopup="dialog">
              <MapPin className="w-5 h-5 text-primary shrink-0" aria-hidden />
              <span className="flex flex-col min-w-0 flex-1 leading-snug">
                <span className="text-[16px] font-semibold truncate">{areaName}</span>
                {street && <span className="text-[14px] font-medium truncate">{streetName(street)}</span>}
                <span className="text-[14px] text-muted-foreground truncate">{typeText} · {periodLabel(from, to, datasetFrom, datasetTo, years, true)}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 h-11 px-2.5 rounded-lg bg-primary text-primary-foreground text-[14px] font-medium shrink-0">
                <SlidersHorizontal className="w-4 h-4" aria-hidden />{tx.selection.change}
              </span>
            </button>
          </DrawerTrigger>
          <DrawerContent className="max-h-[92dvh] bg-card rounded-t-2xl shadow-lg" aria-describedby="selection-sheet-desc" aria-modal="true" onCloseAutoFocus={focusInPlace(sheetButton)}>
            <div className="flex items-center justify-between pl-4 pr-2 pt-1 pb-2 border-b">
              <DrawerTitle className="font-display text-[20px] font-bold tracking-normal">{tx.selection.sheetTitle}</DrawerTitle>
              <DrawerClose className={iconBtnCls} aria-label={tx.selection.close}><X className="w-[22px] h-[22px]" aria-hidden /></DrawerClose>
            </div>
            <DrawerDescription id="selection-sheet-desc" className="sr-only">{tx.selection.sheetDesc}</DrawerDescription>
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-4 pb-6 flex flex-col gap-7" data-vaul-no-drag>
              <fieldset className="flex flex-col gap-2">
                <legend className="text-[13px] font-semibold tracking-wide text-muted-foreground mb-2">{tx.selection.areaLegend}</legend>
                <AreaPicker quartiers={quartiers} communes={communes} arrNames={arrNames} area={area} selArr={selArr} street={street} onSelect={(a, via) => selectArea(a, via)} onSelectStreet={onSelectStreet} />
              </fieldset>
              <fieldset>
                <legend className="text-[13px] font-semibold tracking-wide text-muted-foreground mb-2">{tx.selection.propertyLegend}</legend>
                <Segmented label={tx.selection.propertyType} testId="sheet-type" value={ptype} onChange={setType} options={TYPES} stretch tall />
              </fieldset>
              <fieldset>
                <legend className="text-[13px] font-semibold tracking-wide text-muted-foreground mb-2">{tx.selection.periodLegend}</legend>
                <TimeControl chartView={chartView} from={from} to={to} datasetFrom={datasetFrom} datasetTo={datasetTo} years={years}
                  onChange={setPeriod} isDark={isDark} tall />
              </fieldset>
            </div>
            <div className="px-4 pt-3 pb-[max(16px,env(safe-area-inset-bottom))] border-t flex flex-col gap-2">
              <p className="text-[14px] text-muted-foreground text-center">{tx.selection.behind}</p>
              <DrawerClose className={primaryBtnCls} data-testid="button-sheet-done">
                {updating ? tx.selection.updatingDots : count != null ? tx.selection.show(tx.sales(num(count), count)) : tx.selection.done}
              </DrawerClose>
            </div>
          </DrawerContent>
        </Drawer>
      </div>

      {/* The requested Selection did not load: the panels keep the previous one, with its own labels. */}
      {failed && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 md:px-8 py-2 border-t text-[14px]" data-testid="selection-failed">
          <p className="flex-1 min-w-[16em]">{tx.selection.failed}</p>
        </div>
      )}

      {updating && (
        <div className="absolute inset-x-0 bottom-0 h-0.5 overflow-hidden" aria-hidden>
          <div className="progress-line h-full w-2/5 bg-primary" />
        </div>
      )}
    </section>
  );
});
