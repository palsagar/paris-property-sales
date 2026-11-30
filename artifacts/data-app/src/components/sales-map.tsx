import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import type { GeoJSONSource, LngLatBoundsLike, Map as GlMap, RasterTileSource } from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import "maplibre-gl/dist/maplibre-gl.css";
import type { GeoFeatureCollection } from "@workspace/api-client-react";
import { dotTooltip, type SaleDot } from "@/lib/dots";
import { featureId, type MapFeature } from "@/lib/areas";
import { arrLabel } from "@/lib/fmt";
import { useChartColors } from "@/components/ui-bits";
import { t } from "@/lib/i18n/messages";

// MapLibre runs part of its work in a worker, which the build ships as a file of its own.
maplibregl.setWorkerUrl(workerUrl);

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const COARSE = typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

// MapLibre counts zoom levels for 512 px tiles, so each level here is one less than the same view in a 256 px tile map.
// Far enough out to frame Paris and the nearby Communes; Fontainebleau and Meaux need a zoom out.
const HOME = { center: [2.38, 48.85] as [number, number], zoom: 10 };
const FOCUS_MAX_ZOOM = 12;
// Notre-Dame, the centre of Paris.
const PARIS_CENTRE: [number, number] = [2.349, 48.853];

const tiles = (isDark: boolean) =>
  [`https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/${isDark ? "World_Dark_Gray_Base" : "World_Light_Gray_Base"}/MapServer/tile/{z}/{y}/{x}`];

type Ring = [number, number][];
type Shape = { type?: string; features?: Shape[]; geometry?: { type: string; coordinates: unknown }; properties?: unknown };

/** The outer rings of a feature or a collection of features. */
function outerRings(shape: Shape): Ring[] {
  if (shape.features) return shape.features.flatMap(outerRings);
  const g = shape.geometry;
  if (!g) return [];
  return g.type === "Polygon" ? [(g.coordinates as Ring[])[0]!] : g.type === "MultiPolygon" ? (g.coordinates as Ring[][]).map((p) => p[0]!) : [];
}

function boxOf(rings: Ring[]): [[number, number], [number, number]] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const r of rings) for (const [x, y] of r) { if (x < w) w = x; if (x > e) e = x; if (y < s) s = y; if (y > n) n = y; }
  return [[w, s], [e, n]];
}

/** The centre of a ring's area, which sits inside a long shape such as the 11e, unlike the centre of its box. */
function ringCentre(r: Ring): [number, number] {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const f = r[j]![0] * r[i]![1] - r[i]![0] * r[j]![1];
    a += f; cx += (r[j]![0] + r[i]![0]) * f; cy += (r[j]![1] + r[i]![1]) * f;
  }
  return a ? [cx / (3 * a), cy / (3 * a)] : r[0]!;
}

const EMPTY = { type: "FeatureCollection" as const, features: [] };

/**
 * The map, drawn by MapLibre on the graphics card. One map lives for the life of the component. A change of colours or
 * of the selected Area only updates feature states, and a change of level or mode only replaces the data of a source,
 * so an animation tick never rebuilds the map.
 *
 * The figures of the Area or dot under the pointer show in a readout fixed in a corner of the map, so nothing covers
 * the place the Visitor looks at. The readout moves to the other corner when the pointer comes near it.
 *
 * Zoom: with a mouse or a trackpad, the wheel and a pinch zoom the map once the pointer has moved over it. A page
 * scroll that carries the map under a still pointer keeps scrolling the page. On a touch screen one finger scrolls
 * the page and two fingers move and zoom the map.
 */
export default function SalesMap({ level, bounds, isDark, fillFor, tooltipFor, stateOf, onSelect, styleKey, dots, pointScale, dotName, onSelectDot, focusFeature, focusWide, focusMaxZoom = FOCUS_MAX_ZOOM, outline, outlineOnly, labels = false }: {
  level: "arr" | "quartier"; bounds?: GeoFeatureCollection; isDark: boolean; labels?: boolean;
  /** `focusWide`: frame the focused Area together with the centre of Paris (a Commune). `outline`: a shape the drawn level does not hold, such as a Quartier on the Arrondissement map. */
  focusWide: boolean; focusMaxZoom?: number; outline: object | null;
  fillFor: (id: string) => string | null; tooltipFor: (id: string, p: MapFeature) => string;
  stateOf: (p: MapFeature) => { selected: boolean; focus: boolean }; onSelect: (p: MapFeature) => void; styleKey: string;
  dots?: SaleDot[]; pointScale: (v: number) => string; dotName: (d: SaleDot) => string; onSelectDot: (d: SaleDot) => void; focusFeature: object | null; outlineOnly: boolean;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<GlMap | null>(null);
  const [failed, setFailed] = useState(false);
  const [readout, setReadout] = useState<{ html: string; right: boolean } | null>(null);
  const c = useChartColors(isDark);

  // The handlers of the map read the latest props through this ref, so they are attached once.
  const live = useRef({ tooltipFor, onSelect, dots, dotName, onSelectDot });
  live.current = { tooltipFor, onSelect, dots, dotName, onSelectDot };

  // The features, each with the id that the figures use.
  const areas = useMemo(() => (bounds ? {
    type: "FeatureCollection" as const,
    features: (bounds.features as unknown as { properties: MapFeature }[]).map((f) => ({ ...f, properties: { ...f.properties, fid: featureId(f.properties) } })),
  } : null), [bounds]);

  // Create the map once.
  useEffect(() => {
    const el = box.current!;
    let m: GlMap;
    try {
      m = new maplibregl.Map({
        container: el, center: HOME.center, zoom: HOME.zoom, minZoom: 8, maxZoom: 17,
        dragRotate: false, pitchWithRotate: false, fadeDuration: 0, touchPitch: false, attributionControl: false,
        // A phone: one finger scrolls the page, two fingers move the map. MapLibre shows the hint itself.
        cooperativeGestures: COARSE,
        // Print and "Save as PDF" read the canvas after it was drawn.
        canvasContextAttributes: { preserveDrawingBuffer: true },
        locale: {
          "NavigationControl.ZoomIn": t().map.zoomIn, "NavigationControl.ZoomOut": t().map.zoomOut,
          "CooperativeGesturesHandler.MobileHelpText": t().map.touchHint,
        },
        style: {
          version: 8,
          sources: { base: { type: "raster", tiles: tiles(document.documentElement.classList.contains("dark")), tileSize: 256, maxzoom: 16 } },
          // No fade: a tile shows when it arrives, and the map does not redraw for the length of a fade.
          layers: [{ id: "base", type: "raster", source: "base", paint: { "raster-fade-duration": 0 } }],
        },
      });
    } catch {
      setFailed(true);
      return;
    }
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), "bottom-right");
    m.addControl(new maplibregl.AttributionControl({ compact: false, customAttribution: t().map.tiles }), "bottom-left");
    el.setAttribute("role", "region");
    el.setAttribute("aria-label", t().map.label);
    m.getCanvas().setAttribute("aria-label", t().map.label);

    // The wheel zooms only after the pointer itself moved over the map. After a page scroll the browser reports the
    // pointer at the same place on the screen, which does not count as a move.
    let armed = false, sx = -1, sy = -1;
    const onMove = (e: MouseEvent) => { if (e.screenX !== sx || e.screenY !== sy) { if (sx !== -1) armed = true; sx = e.screenX; sy = e.screenY; } };
    const onLeave = () => { armed = false; sx = sy = -1; };
    const onScroll = () => { armed = false; };
    const onWheel = (e: WheelEvent) => { if (!armed && !e.ctrlKey && !e.metaKey) e.stopPropagation(); };
    el.addEventListener("mousemove", onMove);
    el.addEventListener("mouseleave", onLeave);
    el.addEventListener("wheel", onWheel, { capture: true });
    window.addEventListener("scroll", onScroll, { passive: true });

    // The map measures its box once. A map hidden on a phone (the Map / List tabs) or resized must measure it again.
    const ro = new ResizeObserver(() => m.resize());
    ro.observe(el);

    m.on("load", () => {
      m.addSource("areas", { type: "geojson", data: EMPTY, promoteId: "fid" });
      m.addSource("outline", { type: "geojson", data: EMPTY });
      m.addSource("dots", { type: "geojson", data: EMPTY });
      m.addLayer({ id: "areas-fill", type: "fill", source: "areas", paint: { "fill-color": "#000", "fill-opacity": 0 } });
      m.addLayer({ id: "areas-line", type: "line", source: "areas", paint: { "line-width": 0.8 } });
      // The selected and the hovered Area: a line in the text colour, on top of every other boundary.
      m.addLayer({ id: "areas-mark", type: "line", source: "areas", layout: { "line-join": "round" },
        paint: { "line-width": ["case", ["boolean", ["feature-state", "sel"], false], 2.8, ["boolean", ["feature-state", "hover"], false], 2, 0] } });
      m.addLayer({ id: "outline", type: "line", source: "outline", paint: { "line-width": 2.5, "line-dasharray": [2.4, 1.6] } });
      m.addLayer({ id: "dots", type: "circle", source: "dots", paint: {
        "circle-radius": ["get", "r"], "circle-color": ["get", "c"], "circle-opacity": 0.78,
        "circle-stroke-width": ["case", ["boolean", ["feature-state", "hover"], false], 2, 0],
      } });
      setMap(m);
    });

    // Hover: one feature at a time. The readout changes only when the pointer enters another feature.
    let hover: { source: string; id: string | number } | null = null;
    const clear = () => {
      if (hover) m.setFeatureState(hover, { hover: false });
      hover = null;
      m.getCanvas().style.cursor = "";
      setReadout(null);
    };
    const featureAt = (p: maplibregl.Point) => m.getLayer("dots") ? m.queryRenderedFeatures(p, { layers: ["dots", "areas-fill"] })[0] : undefined;
    const htmlOf = (f: maplibregl.MapGeoJSONFeature) => {
      if (f.source === "dots") { const d = live.current.dots?.[f.id as number]; return d ? dotTooltip(d, live.current.dotName(d)) : ""; }
      const p = f.properties as MapFeature & { fid: string };
      return live.current.tooltipFor(p.fid, p);
    };
    const show = (e: maplibregl.MapMouseEvent) => {
      const f = featureAt(e.point);
      if (!f || f.id == null) { clear(); return; }
      // The readout sits at the top left, and moves to the top right while the pointer is under it.
      const right = e.point.x < 300 && e.point.y < 240;
      if (hover && hover.source === f.source && hover.id === f.id) { setReadout((r) => (r && r.right !== right ? { ...r, right } : r)); return; }
      if (hover) m.setFeatureState(hover, { hover: false });
      hover = { source: f.source, id: f.id };
      m.setFeatureState(hover, { hover: true });
      m.getCanvas().style.cursor = "pointer";
      setReadout({ html: htmlOf(f), right });
    };
    m.on("mousemove", show);
    m.on("mouseout", clear);
    m.on("click", (e) => {
      const f = featureAt(e.point);
      if (!f) return;
      // A tap has no hover, so it shows the readout as well.
      if (COARSE) show(e);
      if (f.source === "dots") { const d = live.current.dots?.[f.id as number]; if (d) live.current.onSelectDot(d); }
      else live.current.onSelect(f.properties as MapFeature);
    });

    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      el.removeEventListener("mousemove", onMove);
      el.removeEventListener("mouseleave", onLeave);
      el.removeEventListener("wheel", onWheel, { capture: true });
      m.remove();
    };
  }, []);

  // Theme: the base tiles and the line colours.
  useEffect(() => {
    if (!map) return;
    (map.getSource("base") as RasterTileSource).setTiles(tiles(isDark));
    map.setPaintProperty("areas-mark", "line-color", c.ink);
    map.setPaintProperty("outline", "line-color", c.ink);
    map.setPaintProperty("dots", "circle-stroke-color", c.ink);
  }, [map, isDark, c.ink]);

  // Mode: filled Areas, or outlines only under the dots.
  useEffect(() => {
    if (!map) return;
    map.setPaintProperty("areas-fill", "fill-color", ["coalesce", ["feature-state", "fill"], c.nodata]);
    map.setPaintProperty("areas-fill", "fill-opacity", outlineOnly ? 0 : ["coalesce", ["feature-state", "op"], 0.35]);
    map.setPaintProperty("areas-line", "line-color", outlineOnly ? c.ink : c.paper);
    map.setPaintProperty("areas-line", "line-opacity", outlineOnly ? 0.55 : 1);
  }, [map, outlineOnly, c.ink, c.paper, c.nodata]);

  useEffect(() => { if (map && areas) (map.getSource("areas") as GeoJSONSource).setData(areas as never); }, [map, areas]);
  useEffect(() => { if (map) (map.getSource("outline") as GeoJSONSource).setData((outline ?? EMPTY) as never); }, [map, outline]);
  useEffect(() => {
    if (!map) return;
    (map.getSource("dots") as GeoJSONSource).setData({
      type: "FeatureCollection",
      features: (dots ?? []).map((d, i) => ({ type: "Feature", id: i, geometry: { type: "Point", coordinates: [d.lon, d.lat] }, properties: { r: d.radius, c: pointScale(d.medianPricePerSqm) } })),
    });
  }, [map, dots, pointScale]);

  // Colours and selection: feature states only.
  const fillRef = useRef(fillFor); fillRef.current = fillFor;
  const stateRef = useRef(stateOf); stateRef.current = stateOf;
  useEffect(() => {
    if (!map || !areas) return;
    for (const f of areas.features) {
      const p = f.properties as MapFeature & { fid: string };
      const { selected, focus } = stateRef.current(p);
      const fill = fillRef.current(p.fid);
      map.setFeatureState({ source: "areas", id: p.fid }, { fill, op: fill ? (focus ? 0.82 : 0.3) : 0.35, sel: selected });
    }
  }, [map, areas, styleKey, isDark]);

  // Frames the focused Area with its surroundings, so a Visitor can still place it in Paris: a small Area stops at
  // FOCUS_MAX_ZOOM, where a Quartier shows with the centre of Paris around it, and the frame of a Commune (`wide`)
  // reaches to the centre of Paris.
  const first = useRef(true);
  useEffect(() => {
    if (!map) return;
    const duration = reduceMotion() ? 0 : 800;
    if (focusFeature) {
      const rings = outerRings(focusFeature as Shape);
      if (focusWide) rings.push([PARIS_CENTRE]);
      map.fitBounds(boxOf(rings) as LngLatBoundsLike, { padding: 30, maxZoom: focusMaxZoom, duration });
    } else if (!first.current) map.easeTo({ ...HOME, duration });
    first.current = false;
  }, [map, focusFeature, focusWide, focusMaxZoom]);

  // The number of each Arrondissement, written at the centre of its shape where the shape is wide enough to hold it.
  // The widest shapes go first, and a label that would touch one already written is left out, so "11e" and "20e" never
  // run together. The labels repeat what the readout and the ranking say, so screen readers skip them.
  useEffect(() => {
    if (!map || !areas || !labels || level !== "arr") return;
    const items = areas.features.filter((f) => (f.properties as MapFeature).id === undefined).map((f) => {
      const ring = outerRings(f as Shape)[0]!;
      const text = arrLabel((f.properties as MapFeature).arr as number);
      const el = document.createElement("div");
      el.className = "map-label";
      el.textContent = text;
      el.setAttribute("aria-hidden", "true");
      // About 7.5 px a character at 12 px, and a little room around it.
      return { marker: new maplibregl.Marker({ element: el }).setLngLat(ringCentre(ring)), at: ringCentre(ring), b: boxOf([ring]), w: text.length * 7.5 + 6, h: 18, on: false };
    });
    const widthOf = (b: [[number, number], [number, number]]) => map.project(b[1]).x - map.project(b[0]).x;
    let frame = 0;
    const fit = () => {
      frame = 0;
      const placed: { x: number; y: number; w: number; h: number }[] = [];
      for (const it of [...items].sort((a, b) => widthOf(b.b) - widthOf(a.b))) {
        const p = map.project(it.at);
        const r = { x: p.x - it.w / 2, y: p.y - it.h / 2, w: it.w, h: it.h };
        const clear = widthOf(it.b) >= 34 && !placed.some((o) => r.x < o.x + o.w && o.x < r.x + r.w && r.y < o.y + o.h && o.y < r.y + r.h);
        if (clear) placed.push(r);
        if (clear !== it.on) { if (clear) it.marker.addTo(map); else it.marker.remove(); it.on = clear; }
      }
    };
    const onZoom = () => { if (!frame) frame = requestAnimationFrame(fit); };
    fit();
    map.on("zoom", onZoom);
    return () => { map.off("zoom", onZoom); cancelAnimationFrame(frame); items.forEach((it) => it.marker.remove()); };
  }, [map, areas, labels, level]);

  return (
    <div className="relative h-full w-full">
      <div ref={box} className="h-full w-full" />
      {failed && <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-[14px] text-muted-foreground" role="alert">{t().ui.notLoaded}</p>}
      {/* The same figures are in the ranking beside the map, so a screen reader skips the readout. */}
      {readout?.html && (
        <div className={`absolute top-3 ${readout.right ? "right-3" : "left-3"} z-10 w-max max-w-[min(280px,calc(100%-24px))] rounded-lg border bg-card px-3 py-2.5 text-[13px] leading-[1.45] shadow-md pointer-events-none`}
          aria-hidden data-testid="map-readout" dangerouslySetInnerHTML={{ __html: readout.html }} />
      )}
    </div>
  );
}
