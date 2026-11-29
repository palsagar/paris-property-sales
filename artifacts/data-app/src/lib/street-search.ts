import MiniSearch from "minisearch";
import type { Street } from "@workspace/api-client-react";
import type { Area } from "./areas";
import { TYPES, streetName } from "./street";

/** "11:Rue Oberkampf" or "93048:Rue Victor Hugo". Unique for a Street. */
export function streetKey(s: Pick<Street, "name" | "arrondissement" | "commune">): string {
  return `${s.arrondissement ?? s.commune}:${s.name}`;
}

/** The Area a Street selects: its Arrondissement or its Commune. */
export function streetArea(s: Pick<Street, "arrondissement" | "commune">): Area {
  return s.arrondissement != null ? { kind: "arr", arr: s.arrondissement } : { kind: "commune", id: s.commune! };
}

/** Without accents, in lower case, split on spaces, apostrophes, dots, commas and hyphens. */
const splitWords = (text: string) =>
  text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/['’.,-]/g, " ").split(/\s+/).filter(Boolean);

/** Short forms written in full. "Rond-point" gives two words, as it does in a Street name. */
const FULL = new Map<string, string[]>([
  ...Object.entries(TYPES).map(([short, full]): [string, string[]] => [short, splitWords(full)]),
  // Change with STREET_SHORT_FORMS in scripts/build_paris_sales.py. "Pres" is missing here: the build writes it in full only after "Du".
  ...Object.entries({
    st: "saint", ste: "sainte", fbg: "faubourg", gal: "general", gen: "general", mal: "marechal",
    doc: "docteur", dr: "docteur", pdt: "president", cdt: "commandant",
  }).map(([short, full]): [string, string[]] => [short, [full]]),
]);
const STREET_TYPES = new Set([...Object.values(TYPES).flatMap(splitWords), "rue", "quai", "voie", "villa"]);
const SMALL = new Set(["de", "du", "des", "la", "le", "les", "l", "d", "et", "au", "aux", "sur", "sous", "en"]);
/** "12 ", "12 bis ", "12, " or "12 bis, " in front of words. */
const HOUSE_NUMBER = /^\d+\s*(bis|ter|quater)?\s*(,\s*|\s+)(?=\S)/i;

/** The words the search compares, for a Street name and for a typed text alike. */
export function streetWords(text: string): string[] {
  return splitWords(text).flatMap((w) => FULL.get(w) ?? [w]).filter((w) => !SMALL.has(w));
}

/** The words of a typed text, or null when the text is too short to search Streets. */
export function typedWords(typed: string): string[] | null {
  const text = typed.trimStart().replace(HOUSE_NUMBER, "");
  // Count the characters as typed: "st" is 2, not the 5 of "saint". Small words and a street type as the
  // first word do not count; a street type later on is part of the name, as in "Rue de la Cité".
  const length = splitWords(text)
    .filter((w, i) => !SMALL.has(w) && !(i === 0 && (FULL.get(w) ?? [w]).every((f) => STREET_TYPES.has(f))))
    .reduce((n, w) => n + w.length, 0);
  return length >= 3 ? streetWords(text) : null;
}

type Doc = { id: number; name: string };
export type StreetIndex = { readonly search: MiniSearch<Doc>; readonly streets: readonly Street[] };

/** Builds the index in slices of 1,000 Streets, so that it never blocks typing. */
export async function buildStreetIndex(streets: Street[]): Promise<StreetIndex> {
  const search = new MiniSearch<Doc>({ fields: ["name"], tokenize: streetWords, processTerm: (w) => w });
  await search.addAllAsync(streets.map((s, id) => ({ id, name: streetName(s.name) })), { chunkSize: 1000 });
  return { search, streets };
}

function inArea(s: Street, area: Area): boolean {
  switch (area.kind) {
    case "paris": return s.arrondissement != null;
    case "arr": return s.arrondissement === area.arr;
    // Characters 4 and 5 of a Quartier id are its Arrondissement: 7510101 is in the 1er.
    case "q": return s.arrondissement === Number(area.id.slice(3, 5));
    case "commune": return s.commune === area.id;
    case "department": return s.commune?.startsWith(area.id) ?? false;
  }
}

/** In the current Area first, then more Sales, then the key. */
function rank(streets: Street[], area: Area): Street[] {
  const rows = streets.map((s) => ({ s, inArea: inArea(s, area), key: streetKey(s) }));
  rows.sort((a, b) => Number(b.inArea) - Number(a.inArea) || b.s.sales - a.s.sales || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  return rows.map((r) => r.s);
}

/** Prefix search for the last word only: the Visitor is still typing it. */
const lastWord = (_term: string, i: number, terms: string[]) => i === terms.length - 1;

/** At most `limit` Streets for a typed text, best first. Empty when `typedWords` gives null. */
export function searchStreets(index: StreetIndex, typed: string, area: Area, limit = 8): Street[] {
  const words = typedWords(typed);
  if (!words) return [];
  const query = words.join(" ");
  const exact = index.search.search(query, { combineWith: "AND", prefix: lastWord });
  const found = rank(exact.map((r) => index.streets[r.id]!), area);
  if (found.length < limit) {
    // A second pass forgives one typing mistake in a word of 5 characters or more. Its Streets come after the first pass.
    const seen = new Set(exact.map((r) => r.id as number));
    const corrected = index.search
      .search(query, { combineWith: "AND", prefix: lastWord, fuzzy: (w) => (w.length >= 5 ? 1 : false) })
      .filter((r) => !seen.has(r.id));
    found.push(...rank(corrected.map((r) => index.streets[r.id]!), area));
  }
  return found.slice(0, limit);
}
