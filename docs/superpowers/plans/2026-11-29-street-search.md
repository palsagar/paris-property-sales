# Street Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The search box of the Area picker also finds Streets, tolerates typing mistakes, and a chosen Street narrows the Sales list.

**Architecture:** The server serves the list of Streets once (`GET /api/streets`). The browser downloads it when the picker first opens, builds a MiniSearch index in slices, and searches it locally on each keystroke. A chosen Street is a new optional field of the view state, written to the URL, and sent as a `street` parameter by the Sales list only.

**Tech Stack:** Python (data build, `unittest`), DuckDB, Express, OpenAPI with Orval codegen, Zod, React, cmdk 1.1.1, MiniSearch 7.2.0, Node's test runner through tsx, Playwright (latency test).

**Spec:** `docs/superpowers/specs/2026-11-29-street-search.md`. Read it first, then `CONTEXT.md` (the term "Street") and `docs/adr/0008-street-narrows-the-sales-list-only.md`.

## Global Constraints

- Use the `CONTEXT.md` terms in code, text and commit messages: Street, Area, Sale, Selection, Visitor. Never "address".
- pnpm is not installed globally. Write `npx -y pnpm@10.26.1` wherever this plan writes `pnpm`.
- Never commit `artifacts/api-server/data/sales.duckdb` or `data-raw/src/`.
- Edit `lib/api-spec/openapi.yaml` first, then run codegen. Never edit a `generated/` folder by hand.
- Every visible text goes into both `artifacts/data-app/src/lib/i18n/en.ts` and `fr.ts`. Street names are the same in both languages.
- No analytics event carries a Street name or the typed text.
- Area matching does not change. `searchScore` in `lib/areas.ts` and its tests stay as they are.
- A keystroke in the search box costs at most 50 ms of main-thread work in the latency test, with no request to `/api` per keystroke. A Selection change stays within 200 ms.
- At most 8 Streets are shown. Streets appear from the third typed character, not counting street-type words.
- Read `DESIGN.md` before any change of appearance. Use the colour roles of `index.css`, 14 px label text, Lucide icons, 44 px touch targets.
- Do not push to `main` and do not merge. A merge is a production deployment and needs the user's agreement.
- Keep changes surgical: touch no code that this plan does not name, except to make it compile.

## Review Focus

1. **Choosing a Street inside the Area that is already selected.** The Area must stay selected. `areaChange` clicks a selected Area off to Paris, so the Street path must not go through it. Test in Task 4.
2. **The Street list has not arrived, or its download failed.** Area search works exactly as today, and no error or empty "Streets" heading appears. Test in Task 6.
3. **A typed text made only of small words or a street type** ("rue de la", "av"), **or a number alone** ("75011", "11"). No Street appears, nothing throws, and the Arrondissement is still the first result. Test in Task 3.
4. **The same Street name in two Areas** ("Rue Victor Hugo" in two Communes). The Sales list shows the chosen Area's Sales only, and the picker shows two rows that can be told apart. Tests in Task 2 and Task 3.
5. **A link whose Street no longer exists, or whose Street sits on an Area that cannot hold one** (`?q=7510501&street=X`, `?street=X` alone). The Street is dropped and the Area shows. Tests in Task 4 and Task 5.

---

### Task 1: Branch, and canonical Street names in the data build

**Files:**
- Modify: `scripts/build_paris_sales.py` (the line `"street": r["adresse_nom_voie"].title(),` near l.329, plus one new function and one constant)
- Test: `scripts/test_data_scripts.py`

**Interfaces:**
- Produces: the `street` column of `sales.duckdb` holds canonical names. `canonical_street(raw: str) -> str` in `build_paris_sales.py`.

- [ ] **Step 1: Create the branch and commit the documents that already exist**

```bash
git switch -c street-search
git add CONTEXT.md docs/adr/0008-street-narrows-the-sales-list-only.md docs/superpowers/specs/2026-11-29-street-search.md docs/superpowers/plans/2026-11-29-street-search.md
git commit -m "Define the Street, and plan the Street search"
```

- [ ] **Step 2: Write the failing test** as a new class `CanonicalStreetTest(unittest.TestCase)` in `scripts/test_data_scripts.py`

```python
def test_expands_short_forms_inside_the_name(self):
    self.assertEqual(canonical_street("RUE DU FBG ST ANTOINE"), "Rue Du Faubourg Saint Antoine")
    self.assertEqual(canonical_street("AV DU GAL LECLERC"), "Av Du General Leclerc")
    self.assertEqual(canonical_street("RUE DU DOC ROUX"), "Rue Du Docteur Roux")

def test_keeps_the_leading_street_type_short(self):
    # The dashboard writes the type in full (lib/street.ts). "St" as a first word is not "Saint".
    self.assertEqual(canonical_street("BD DE SEBASTOPOL"), "Bd De Sebastopol")
    self.assertEqual(canonical_street("ST JEAN"), "St Jean")

def test_gives_one_spelling_to_an_apostrophe(self):
    self.assertEqual(canonical_street("AV DE L'EUROPE"), "Av De L Europe")
    self.assertEqual(canonical_street("RUE DE L ODEON"), "Rue De L Odeon")

def test_joins_runs_of_spaces(self):
    self.assertEqual(canonical_street("  RUE   DE  RIVOLI "), "Rue De Rivoli")
    self.assertEqual(canonical_street(""), "")
```

- [ ] **Step 3: Run it and see it fail**

Run: `cd scripts && uv run test_data_scripts.py CanonicalStreetTest`
Expected: an import or name error for `canonical_street`.

- [ ] **Step 4: Implement `canonical_street(raw: str) -> str`** and use it in `classify_mutation` in place of `.title()`

The table is fixed. It was measured on the October 2026 release (count of distinct names that hold the word, where known):

```python
# Short forms that DVF writes inside a street name. The first word is the street type and is left alone.
STREET_SHORT_FORMS = {
    "St": "Saint", "Ste": "Sainte", "Fbg": "Faubourg", "Gal": "General", "Gen": "General", "Mal": "Marechal",
    "Doc": "Docteur", "Dr": "Docteur", "Pres": "President", "Pdt": "President", "Cdt": "Commandant",
}
```

Order of work: replace `'` and `’` with a space, split on whitespace, title-case each word, replace every word after the first through the table, join with one space.

- [ ] **Step 5: Run all the Python tests**

Run: `cd scripts && uv run test_data_scripts.py`
Expected: OK. If an existing test asserts a street with an apostrophe or one of the short forms, update its expected value to the canonical name.

- [ ] **Step 6: Rebuild the local data file and check the merge**

Run: `uv run scripts/build_paris_sales.py` (the raw file `data-raw/src/dvf.csv` is already present; if it is not, run `uv run scripts/update_data.py`, a 610 MB download).
Then check with a read-only DuckDB query (the `@duckdb/node-api` module is in `artifacts/api-server/node_modules`; there is no DuckDB command-line program):
`SELECT street, count(*) FROM sales WHERE arr = 11 AND street LIKE '%Antoine%' GROUP BY 1`
Expected: one row "Rue Du Faubourg Saint Antoine" with about 460 Sales, and no row with "Fbg". The total number of Sales is unchanged: 404,582.

- [ ] **Step 7: Commit**

```bash
git add scripts/build_paris_sales.py scripts/test_data_scripts.py
git commit -m "Write one canonical name for each Street in the data build"
```

---

### Task 2: The contract and the server: the Street list and the `street` filter

**Files:**
- Modify: `lib/api-spec/openapi.yaml` (new path `/streets`, new schemas `Street` and `StreetList`, new parameter `Street` used by `/sales/transactions` only)
- Modify: `artifacts/api-server/src/lib/salesQueries.ts` (`SaleFilter`, `saleWhere`, new `streetList`)
- Create: `artifacts/api-server/src/routes/streets.ts`; Modify: `artifacts/api-server/src/routes/index.ts`
- Modify: `artifacts/api-server/src/lib/responseCache.ts` (`QUERY_SCHEMAS`)
- Modify: `artifacts/api-server/src/routes/sales.ts` only if `toFilter` does not already pass `street` through
- Test: `artifacts/api-server/src/lib/salesQueries.test.ts`, `artifacts/api-server/src/lib/responseCache.test.ts`

**Interfaces:**
- Produces, in the contract:
  - `GET /streets`, operationId `listStreets`, no parameters, response `StreetList = { items: Street[] }`.
  - `Street = { name: string; arrondissement: integer | null; commune: string | null; sales: integer }`, all four required. Exactly one of `arrondissement` and `commune` is not null.
  - Parameter `Street`: `name: street`, in query, optional, `type: string`, `minLength: 1`, `maxLength: 60`.
- Produces, generated: `useListStreets`, `getListStreetsQueryOptions`, `type Street` in `@workspace/api-client-react`; `ListStreetsResponse` in `@workspace/api-zod`; `street?: string` in `ListTransactionsParams`.
- Produces, server: `streetList(db: SalesDb): Promise<{ name: string; arr: number | null; commune: string | null; sales: number }[]>`; `SaleFilter.street?: string`.

- [ ] **Step 1: Edit `openapi.yaml`** as described under Interfaces, then run `pnpm --filter @workspace/api-spec run codegen`. Expected: the generated folders change and `pnpm run typecheck` passes.

- [ ] **Step 2: Write the failing server tests** in `salesQueries.test.ts`, with the file's existing fixture helpers. Add fixture Sales as needed so that "Rue A" exists in Arrondissement 1 (the existing Sale `s1`) and also in one Commune.

```ts
test("streetList gives one row for each Street, with its count of Sales", async () => {
  const rows = await streetList(db);
  const inFirst = rows.find((r) => r.name === "Rue A" && r.arr === 1);
  assert.deepEqual(inFirst, { name: "Rue A", arr: 1, commune: null, sales: 1 });
  // The same name in a Commune is another Street.
  assert.equal(rows.filter((r) => r.name === "Rue A").length, 2);
  assert.ok(rows.every((r) => r.name !== ""));
});

test("a street filter keeps the Sales of that Street in the named Area only", async () => {
  const page = await transactionPage(db, { arrondissement: 1, street: "Rue A" }, "date", "desc", 25, 0);
  assert.deepEqual(page.items.map((i) => i.id), ["s1"]);
  const none = await transactionPage(db, { arrondissement: 2, street: "Rue A" }, "date", "desc", 25, 0);
  assert.equal(none.total, 0);
});
```

Add to `responseCache.test.ts`, in the style of its existing cases: a second `GET /streets` answers with `X-Cache: HIT`.

- [ ] **Step 3: Run them and see them fail**

Run: `pnpm --filter @workspace/api-server exec node --import tsx --test --test-name-pattern="street" "src/**/*.test.ts"`
Expected: FAIL, `streetList` is not exported.

- [ ] **Step 4: Implement**

- `saleWhere`: when `f.street !== undefined`, add the condition `street = $fStreet`.
- `streetList`: one query, `SELECT street AS name, arr, commune, count(*)::INTEGER AS sales FROM sales WHERE street <> '' GROUP BY street, arr, commune ORDER BY sales DESC, name`. The order puts the busiest Streets first, so a cut-off response still holds them.
- `routes/streets.ts`: `router.get("/streets", …)` answers `ListStreetsResponse.parse({ items })`, with `arr` renamed to `arrondissement`, as `routes/sales.ts` does for a Sale. Mount it in `routes/index.ts`.
- `QUERY_SCHEMAS`: add `["/streets", NO_QUERY]`.
- Do not add `/streets` to `warmUrls()`. The query is one GROUP BY, and `warmUrls()` must mirror `selectionQueries()`.

- [ ] **Step 5: Run the server tests and the type check**

Run: `pnpm --filter @workspace/api-server run test && pnpm run typecheck`
Expected: all pass.

- [ ] **Step 6: Measure the response** against the built server (commands in `CLAUDE.md`; run on port 3210 as the handoff notes describe)

Run: `curl -s --compressed -o /dev/null -w '%{size_download} bytes on the wire, %{time_total} s\n' http://localhost:3210/api/streets` and `curl -s http://localhost:3210/api/streets | wc -c`
Expected: about 24,700 items. Write both sizes into the commit message. If the compressed size is above 400 kB, stop and report to the user before going on: the remedy is a more compact response shape, which changes the contract.

- [ ] **Step 7: Commit**

```bash
git add lib/api-spec lib/api-zod lib/api-client-react artifacts/api-server/src
git commit -m "Serve the list of Streets, and filter the Sales list by Street"
```

---

### Task 3: The search itself, as pure functions

**Files:**
- Modify: `artifacts/data-app/package.json` (add `minisearch` `7.2.0`)
- Modify: `artifacts/data-app/src/lib/street.ts` (export the existing `TYPES` constant; no other change)
- Create: `artifacts/data-app/src/lib/street-search.ts`
- Test: `artifacts/data-app/src/lib/street-search.test.ts`

**Interfaces:**
- Consumes: `type Street` from `@workspace/api-client-react`; `type Area` from `./areas`; `TYPES` and `streetName` from `./street`.
- Produces:

```ts
/** "11:Rue Oberkampf" or "93048:Rue Victor Hugo". Unique for a Street. */
export function streetKey(s: Pick<Street, "name" | "arrondissement" | "commune">): string;
/** The Area a Street selects: its Arrondissement or its Commune. */
export function streetArea(s: Pick<Street, "arrondissement" | "commune">): Area;
/** The words the search compares, for a Street name and for a typed text alike. */
export function streetWords(text: string): string[];
/** The words of a typed text, or null when the text is too short to search Streets. */
export function typedWords(typed: string): string[] | null;
export type StreetIndex; // opaque
/** Builds the index in slices of 1,000 Streets, so that it never blocks typing. */
export function buildStreetIndex(streets: Street[]): Promise<StreetIndex>;
/** At most `limit` Streets for a typed text, best first. Empty when `typedWords` gives null. */
export function searchStreets(index: StreetIndex, typed: string, area: Area, limit?: number): Street[];
```

- [ ] **Step 1: Add the dependency**

Run: `pnpm --filter @workspace/data-app add minisearch@7.2.0`

- [ ] **Step 2: Write the failing tests** in `street-search.test.ts` (Node's test runner, as `areas.test.ts` in the same folder)

Use this list of Streets in every test:

```ts
const S = (name: string, where: number | string, sales: number): Street =>
  typeof where === "number" ? { name, arrondissement: where, commune: null, sales } : { name, arrondissement: null, commune: where, sales };
const STREETS = [
  S("Rue Oberkampf", 11, 300), S("Rue De Rivoli", 1, 200), S("Rue De Rivoli", 4, 250), S("Bd Voltaire", 11, 400),
  S("Av Jean Jaures", 19, 500), S("Av Jean Jaures", "93048", 90), S("Rue Du Faubourg Saint Antoine", 11, 460),
  S("Rue De L Odeon", 6, 80), S("Rue Victor Hugo", "93048", 70), S("Rue Victor Hugo", "92044", 150),
  S("Rue Du 11 Novembre", "94028", 30), S("Rue La Fayette", 9, 220),
];
const names = (typed: string, area: Area = { kind: "paris" }) => searchStreets(index, typed, area).map(streetKey);
```

```ts
test("streetWords writes short forms in full and drops small words", () => {
  assert.deepEqual(streetWords("Bd Voltaire"), ["boulevard", "voltaire"]);
  assert.deepEqual(streetWords("rue du fbg st-antoine"), ["rue", "faubourg", "saint", "antoine"]);
  assert.deepEqual(streetWords("Rue de l'Odéon"), ["rue", "odeon"]);
});

test("typedWords needs three characters besides the street type", () => {
  assert.equal(typedWords("ob"), null);
  assert.equal(typedWords("rue ob"), null);
  assert.equal(typedWords("av"), null);
  assert.equal(typedWords("rue de la"), null);
  assert.equal(typedWords(""), null);
  assert.deepEqual(typedWords("rue obe"), ["rue", "obe"]);
});

test("typedWords drops a house number in front of words, and keeps a number alone", () => {
  assert.deepEqual(typedWords("12 rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("12 bis rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("75011"), ["75011"]);
  assert.equal(typedWords("11"), null);
});

test("finds a Street by a prefix, without its type, without accents and in any word order", () => {
  assert.deepEqual(names("oberk"), ["11:Rue Oberkampf"]);
  assert.deepEqual(names("ODÉON"), ["6:Rue De L Odeon"]);
  assert.deepEqual(names("jaures jean", { kind: "arr", arr: 19 })[0], "19:Av Jean Jaures");
  assert.deepEqual(names("bd voltaire"), ["11:Bd Voltaire"]);
  assert.deepEqual(names("fbg st antoine"), ["11:Rue Du Faubourg Saint Antoine"]);
});

test("corrects a typing mistake, and ranks it below a match without one", () => {
  assert.deepEqual(names("oberkmpf"), ["11:Rue Oberkampf"]);
  assert.deepEqual(names("rivolli"), ["4:Rue De Rivoli", "1:Rue De Rivoli"]);
  // "voltaire" matches as typed; a corrected match of another Street never comes before it.
  assert.equal(names("voltaire")[0], "11:Bd Voltaire");
});

test("puts a Street of the current Area first, then the Street with more Sales", () => {
  assert.deepEqual(names("rivoli"), ["4:Rue De Rivoli", "1:Rue De Rivoli"]);
  assert.deepEqual(names("rivoli", { kind: "arr", arr: 1 }), ["1:Rue De Rivoli", "4:Rue De Rivoli"]);
  assert.deepEqual(names("victor hugo", { kind: "department", id: "93" }), ["93048:Rue Victor Hugo", "92044:Rue Victor Hugo"]);
  // A Quartier counts as its Arrondissement: 7510101 is in the 1er.
  assert.equal(names("rivoli", { kind: "q", id: "7510101" })[0], "1:Rue De Rivoli");
});

test("gives no Street for a number alone or for small words, and never throws", () => {
  for (const typed of ["75011", "11", "rue de la", "'", "   ", "l'"]) assert.deepEqual(names(typed), []);
});

test("gives at most the limit", () => {
  assert.equal(searchStreets(index, "rue", { kind: "paris" }, 8).length, 0);
  assert.ok(searchStreets(index, "rue victor", { kind: "paris" }, 1).length <= 1);
});

test("streetArea and streetKey", () => {
  assert.deepEqual(streetArea(STREETS[0]!), { kind: "arr", arr: 11 });
  assert.deepEqual(streetArea(STREETS[5]!), { kind: "commune", id: "93048" });
});
```

- [ ] **Step 3: Run them and see them fail**

Run: `pnpm --filter @workspace/data-app exec node --import tsx --test "src/lib/street-search.test.ts"`
Expected: FAIL, the module does not exist.

- [ ] **Step 4: Implement `street-search.ts`**

The decisions that the signatures and tests do not fix:

- `streetWords`: strip accents (NFD, as `plain` in `areas.ts`), lower-case, turn `'`, `’`, `.` and `-` into spaces, split on whitespace. Replace each word through one table: the keys of `TYPES` map to their values, stripped of accents and lower-cased ("av" → "avenue", "all" → "allee"), plus the short forms of Task 1 in lower case ("st" → "saint", "fbg" → "faubourg", "gal" and "gen" → "general", "mal" → "marechal", "doc" and "dr" → "docteur", "pres" and "pdt" → "president", "cdt" → "commandant"). Then drop the small words: de, du, des, la, le, les, l, d, et, au, aux, sur, sous, en.
- A street-type word is any value of that `TYPES` table after the same treatment, plus "rue", "quai", "voie", "villa".
- `typedWords`: remove a leading house number with `/^\d+\s*(bis|ter|quater)?\s+(?=\S)/i`, take `streetWords`, and return null unless the words that are not street types hold at least 3 characters in total.
- The index is a `MiniSearch` over one field that holds `streetName(s.name)`, with `tokenize: streetWords` and `processTerm: (w) => w`. Fill it with `addAllAsync(documents, { chunkSize: 1000 })`.
- `searchStreets` searches in two passes, both with `combineWith: "AND"` and with `prefix` true for the last word only:
  1. without `fuzzy`;
  2. only if pass 1 gave fewer than `limit` Streets: with `fuzzy: (word) => (word.length >= 5 ? 1 : false)`, keeping the Streets that pass 1 did not give.
  Inside each pass, sort by: in the current Area first, then more Sales, then `streetKey`. Ignore MiniSearch's own score. Pass 1 comes before pass 2.
- A Street is in the current Area when: the Area is All Paris and the Street has an Arrondissement; the Area is that Arrondissement; the Area is a Quartier of that Arrondissement (characters 4 and 5 of the 7-digit id are the Arrondissement number); the Area is that Commune; or the Area is a Department and the Commune code starts with its two digits.

These MiniSearch option names are written from memory of version 7. Check them against the package's type declarations before use, and keep the behaviour above if a name differs.

- [ ] **Step 5: Run the tests**

Run: `pnpm --filter @workspace/data-app run test && pnpm run typecheck`
Expected: all pass, including the untouched `areas.test.ts`.

- [ ] **Step 6: Measure the library on the real list, before any interface work**

Write a throwaway script in the scratchpad (not in the repository) that reads `http://localhost:3210/api/streets`, calls `buildStreetIndex`, and times `searchStreets` for each prefix of "oberkmpf", "avenue jean jaures", "rue victor hugo" and "12 rue du fbg st antoine".
Expected: every search under 10 ms in Node on this machine, and the build under 1.5 s in total. Report the numbers. If a search is above 25 ms, stop and report to the user: the 50 ms limit at a 2x slowdown is then at risk and the library choice must be discussed.

- [ ] **Step 7: Commit**

```bash
git add artifacts/data-app/package.json pnpm-lock.yaml artifacts/data-app/src/lib/street.ts artifacts/data-app/src/lib/street-search.ts artifacts/data-app/src/lib/street-search.test.ts
git commit -m "Search the Streets in the browser, with tolerance for typing mistakes"
```

---

### Task 4: The Street in the view state and the URL

**Files:**
- Modify: `artifacts/data-app/src/lib/view-state.ts` (`ViewState`, `parseView`, `viewQuery`, `historyMode`)
- Modify: `artifacts/data-app/src/lib/areas.ts` (`areaChange` only)
- Modify: `artifacts/data-app/src/lib/selection-queries.ts` (`transactionParams` only)
- Test: the existing test files beside them (`view-state.test.ts`, `areas.test.ts`, `selection-queries.test.ts`)

**Interfaces:**
- Produces:
  - `ViewState.street?: string`: the canonical name as the data holds it ("Rue Oberkampf"), valid only with an Area of kind `arr` or `commune`.
  - `areaChange(current, a, clickOff)` returns `{ area, rank, street: undefined }` whenever it returns an `area`.
  - `historyMode(prev: Pick<ViewState, "area" | "street">, next: Pick<ViewState, "area" | "street">)`.
  - `transactionParams(v: Selection & Pick<ViewState, "street">, c, offset)` adds `street: v.street`.
  - The type `Selection` does not change: a Street is not part of a Selection.

- [ ] **Step 1: Write the failing tests**

```ts
test("a link can carry a Street on an Arrondissement or a Commune", () => {
  assert.equal(parseView("?arr=11&street=Rue+Oberkampf").street, "Rue Oberkampf");
  assert.equal(parseView("?commune=93048&street=Av+De+L+Europe").street, "Av De L Europe");
  assert.equal(viewQuery(parseView("?arr=11&street=Rue+Oberkampf")), "arr=11&street=Rue+Oberkampf");
});

test("a Street on any other Area, an empty one or one above 60 characters is dropped", () => {
  for (const q of ["?street=Rue+A", "?q=7510501&street=Rue+A", "?dept=93&street=Rue+A", "?arr=11&street=", `?arr=11&street=${"a".repeat(61)}`]) {
    assert.equal(parseView(q).street, undefined);
  }
});

test("a new Street adds a history entry, as a new Area does", () => {
  const arr11: Area = { kind: "arr", arr: 11 };
  assert.equal(historyMode({ area: arr11 }, { area: arr11, street: "Rue Oberkampf" }), "push");
  assert.equal(historyMode({ area: arr11, street: "Rue Oberkampf" }, { area: arr11, street: "Rue Oberkampf" }), "replace");
});

test("a change of Area removes the Street", () => {
  const change = areaChange({ kind: "arr", arr: 11 }, { kind: "q", id: "7511101" });
  assert.ok("street" in change && change.street === undefined);
  // Applied as a patch, it clears the Street of the view.
  assert.equal({ street: "Rue Oberkampf", ...change }.street, undefined);
});

test("only the Sales list sends the Street", () => {
  const v = { ...parseView("?arr=11&street=Rue+Oberkampf") };
  assert.equal(transactionParams(v, choices, 0).street, "Rue Oberkampf");
  assert.equal("street" in summaryParams(v), false);
  // Without a Street the request is the one the server warms at startup.
  assert.equal(transactionParams(parseView("?arr=11"), choices, 0).street, undefined);
});
```

(`choices` is the default `PanelChoices` that `selection-queries.test.ts` already builds.)

- [ ] **Step 2: Run them and see them fail**

Run: `pnpm --filter @workspace/data-app run test`
Expected: the five new tests fail.

- [ ] **Step 3: Implement** the four changes listed under Interfaces. `parseView` reads `street` after it has the Area. `viewQuery` writes `street` right after the Area parameter.

- [ ] **Step 4: Run the tests, the type check, and the test that ties `warmUrls()` to `selectionQueries()`**

Run: `pnpm run test && pnpm run typecheck`
Expected: all pass. The warm-URL test must pass without a change to `warmUrls.ts`.

- [ ] **Step 5: Commit**

```bash
git add artifacts/data-app/src/lib
git commit -m "Keep the chosen Street in the view and in the link"
```

---

### Task 5: Show the chosen Street: the Sales list, the Area button, analytics, a wrong link

**Files:**
- Modify: `artifacts/data-app/src/pages/dashboard.tsx` (new `selectStreet` and `clearStreet`; pass `street` down; correct a wrong link)
- Modify: `artifacts/data-app/src/components/transactions.tsx` (props `street?: string` and `onClearStreet: () => void`)
- Modify: `artifacts/data-app/src/components/selection-bar.tsx` (the value of `button-area` and of the phone's `button-selection`; pass `onSelectStreet` to both `AreaPicker` uses, in Task 6)
- Modify: `artifacts/data-app/src/lib/analytics.ts` (`AreaVia` gains `"street-search"`)
- Modify: `artifacts/data-app/src/lib/i18n/en.ts`, `fr.ts`

**Interfaces:**
- Consumes: `ViewState.street`, `transactionParams`, `streetArea`, `streetKey`, `streetName`, `useListStreets`.
- Produces:
  - `selectStreet(s: Street): void` in the dashboard, passed to the Selection bar as `onSelectStreet`.
  - Test ids: `text-sales-street` (the Street shown at the Sales list) and `button-clear-street`.
  - Texts, key `salesList`: `onStreet(name)`, `clearStreet`, `noneOnStreet(name)`.

Texts:

| Key | English | French |
| --- | --- | --- |
| `salesList.onStreet(name)` | `Only ${name}` | `Seulement ${name}` |
| `salesList.clearStreet` | `Show every street` | `Afficher toutes les voies` |
| `salesList.noneOnStreet(name)` | `No Sale on ${name} fits this Selection.` | `Aucune vente ${name} ne correspond à cette sélection.` |

Before writing them, read how `en.ts` and `fr.ts` capitalise "sale" and "selection" in neighbouring texts, and follow that.

- [ ] **Step 1: `selectStreet` and `clearStreet` in `dashboard.tsx`**

- `selectStreet(s)`: do nothing if the view already has this Street on this Area. Otherwise send `track("select-area", { ...areaProps(streetArea(s), names), via: "street-search" })` and patch `{ area: streetArea(s), rank: groupOfArea(streetArea(s)), street: s.name }`. It must not call `areaChange` or `select`: those click a selected Area off to Paris (Review Focus 1).
- `clearStreet()`: patch `{ street: undefined }`. It sends no event.

- [ ] **Step 2: The Sales list**

- `Transactions` takes `street` and `onClearStreet`. It builds its request with `transactionParams({ ...view, street }, choices, page * PAGE)`. Add `street` to the `key` that resets the page, so a new Street starts on page 1.
- When `street` is set, show under the card's title: the text `onStreet(streetName(street))` with `data-testid="text-sales-street"`, and a button with the Lucide `X` icon, `aria-label` `clearStreet`, `data-testid="button-clear-street"`, at least 44 px high and wide on a phone.
- When `street` is set and the response has `total === 0`, show `noneOnStreet(streetName(street))` in place of the list's usual empty text, with the same button.

- [ ] **Step 3: The Area button**

In `selection-bar.tsx`, when the view has a Street the value of the Area field reads `` `${name} · ${streetName(street)}` ``, on the laptop button and on the phone's `button-selection`. The label "Area" does not change.

- [ ] **Step 4: A Street that does not exist in a link**

In `ViewHost` (`dashboard.tsx`, beside the existing correction of an invalid Quartier or Commune): when the first view has a `street`, call `useListStreets` with `enabled` true only in that case. When the list arrives and holds no Street with that name on that Area, call `correct({ street: undefined })`. A failed download leaves the Street in place.

- [ ] **Step 5: Build and check in a browser** (build and run as the handoff notes describe; restart the server after each dashboard build)

Open `http://localhost:3210/?arr=11&street=Rue+Oberkampf`. Expected, each one checked:
1. The Area button reads "11e arrondissement · Rue Oberkampf".
2. The Sales list shows only rows whose Street is Rue Oberkampf, and `text-sales-street` is visible.
3. The key figures at the top equal those of `/?arr=11`.
4. "Houses" keeps the Street. If no house was sold there, the `noneOnStreet` text shows with the button.
5. A click on a Quartier on the map removes the Street from the button, the list and the URL.
6. Back restores the Street.
7. `button-clear-street` removes the Street and keeps the 11e.
8. `/?arr=11&street=Rue+Qui+N+Existe+Pas` ends at `/?arr=11`.
9. `/?q=7510501&street=Rue+A` shows the Quartier with no Street.
10. The page at 375 px wide has no horizontal scroll.

- [ ] **Step 6: Run the checks and commit**

Run: `pnpm run typecheck && pnpm run test`

```bash
git add artifacts/data-app/src
git commit -m "Narrow the Sales list to the chosen Street, and show it in the Area button"
```

---

### Task 6: Streets in the picker

**Files:**
- Modify: `artifacts/data-app/src/components/area-picker.tsx`
- Modify: `artifacts/data-app/src/components/selection-bar.tsx` (pass `street` and `onSelectStreet` to both `AreaPicker` uses; close the popover after a Street is chosen, as after an Area)
- Create: `artifacts/data-app/src/lib/use-street-index.ts`
- Modify: `artifacts/data-app/src/lib/i18n/en.ts`, `fr.ts`

**Interfaces:**
- Consumes: `useListStreets`, `buildStreetIndex`, `searchStreets`, `streetKey`, `streetName`, `selectStreet`.
- Produces:
  - `useStreetIndex(): StreetIndex | null`: starts the download of `/api/streets` when the component that calls it mounts, with `staleTime: Infinity`; gives null until the index is built. The built index is kept at module level, so the second opening of the picker has it at once.
  - `AreaPicker` props `street?: string` and `onSelectStreet: (s: Street) => void`.
  - Test id `option-street-${streetKey(s)}`, for example `option-street-11:Rue Oberkampf`.

Texts:

| Key | English | French |
| --- | --- | --- |
| `picker.find` | `Find an area or a street` | `Trouver un secteur ou une voie` |
| `picker.placeholder` | `11e, Odéon, rue Oberkampf…` | `11e, Odéon, rue Oberkampf…` |
| `picker.streets` | `Streets` | `Voies` |
| `picker.hint` | add one sentence: `A street name finds the sales on that street.` | `Un nom de voie retrouve les ventes de cette voie.` |

The placeholder moves from the component into the two text files. Keep the French word for Area that `fr.ts` already uses in `picker.find`.

- [ ] **Step 1: `useStreetIndex`** as described under Interfaces.

- [ ] **Step 2: The Streets group in `AreaPicker`**

- Call `useStreetIndex()` in `AreaPicker`. Compute `streets = index && search ? searchStreets(index, search, area) : []` in a `useMemo` on `[index, search, area]`.
- When `streets` is not empty, render one more `CommandGroup` with the heading `picker.streets` after the Area groups. Render no group and no heading when it is empty or the index is null (Review Focus 2).
- A Street row shows `streetName(s.name)` and the muted context: `arrLabel(s.arrondissement)` or the Commune's name from the `communes` prop. It shows the `Check` icon when the view has this Street on the selected Area. `onSelect` calls `onSelectStreet(s)`.
- cmdk filters and sorts every item by its `value` through the `filter` prop. Give a Street item the value `` `\u0000street ${streetKey(s)}`.toLowerCase() `` and replace `filter={searchScore}` by a function that returns `0.5` for a value that starts with `\u0000street` and `searchScore(value, search)` otherwise. Every Area match scores 1 or more, so Areas stay above Streets, Enter still selects the first Area when one matches, and the "Nothing matches" text shows only when neither an Area nor a Street matches. `searchScore` itself does not change.
- cmdk may reorder items with equal scores. After the build, check that the Streets appear in the order `searchStreets` gave. If they do not, give the items decreasing scores between 0.5 and 0.4 by position, through a map from value to position.

- [ ] **Step 3: Build and check in a browser**

1. Open the picker and type "oberkmpf". Expected: "Rue Oberkampf · 11e" under the heading "Streets". Enter selects it, the popover closes, and the Sales list is narrowed.
2. Type "montparnasse". Expected: the Quartier Montparnasse is first and Enter selects it. Streets are listed below it.
3. Type "odeo". Expected: the Quartier Odéon is first.
4. Type "75011" and "11". Expected: the 11e arrondissement is first.
5. Type "evry". Expected: Ville-d'Avray is not shown.
6. Type "zzzzzz". Expected: the "Nothing matches" text, with no "Streets" heading.
7. With the 11e and Rue Oberkampf chosen, open the picker, type "voltaire", choose "Boulevard Voltaire · 11e". Expected: the Area stays the 11e (Review Focus 1) and the Street changes.
8. In the browser's developer tools, block the request to `/api/streets` and reload. Expected: Area search works as before, no error text, no "Streets" heading (Review Focus 2).
9. Type "victor hugo". Expected: several rows that differ by the Commune name (Review Focus 4).
10. On a 375 px screen, in the Selection sheet: the same search works, and each Street row is at least 44 px high.
11. With the keyboard only: the arrow keys reach the Street rows, and Escape closes the popover.
12. In French (`fr-FR` browser language): the label, the placeholder, the heading and the hint are French.

- [ ] **Step 4: Run the checks and commit**

Run: `pnpm run typecheck && pnpm run test`

```bash
git add artifacts/data-app/src
git commit -m "Find Streets in the Area picker"
```

---

### Task 7: The latency test, the documents, and the full verification

**Files:**
- Modify: `artifacts/data-app/e2e/latency.mjs` (new section `streets`; new constant `KEY_LIMIT_MS = 50`)
- Modify: `docs/architecture.md`, `CLAUDE.md` (the list of latency sections, if it names them), `PRODUCT.md` only if it lists the limits
- Modify: `README.md` only if it describes the search box

**Interfaces:**
- Consumes: the file's own helpers `openPage`, `reveal`, `measure(p, name, act, { limit, check })`, `settle`, `check`, `search`, `backToParis`.

- [ ] **Step 1: Add the section `streets` to `latency.mjs`**, selected like the other sections by its name on the command line. Read `measure` (l.83) first, and use it for every timing.

Checks, in this order:
1. Open the page, open the picker with `reveal(page, "input-area-search")`, wait for the response of `/api/streets`, then wait until typing "oberk" shows `[data-testid="option-street-11:Rue Oberkampf"]` (at most 5 s), then clear the box.
2. Type "oberkmpf" one character at a time with `page.keyboard.type`. Measure each keystroke with `measure(…, { limit: KEY_LIMIT_MS })`. Do the same for "rue victor hugo" and "12 av jean jaures".
3. While step 2 runs, count the requests whose URL contains `/api/`. Expected: 0.
4. After "oberkmpf", `option-street-11:Rue Oberkampf` is visible. Measure Enter against `LIMIT_MS` with zero added skeletons, as the `steps` section does. Then check: the URL holds `street=Rue+Oberkampf` and `arr=11`; `text-sales-street` is visible; every visible Street cell of `list-sales` reads "Rue Oberkampf".
5. Click `filter-arr-12`. Expected: the URL holds no `street`.
6. In the `analytics` section, add: choosing a Street sends exactly one `select-area` event with `via: "street-search"` and `level: "arrondissement"`, and neither the typed text nor "Oberkampf" appears in any event.
7. In the `behaviour` section's French sweep, type "oberk" before the sweep of `area-picker`, so the typed results are swept too.

- [ ] **Step 2: Run the full latency test against the built app**

Run: `BASE_URL=http://localhost:3210 pnpm --filter @workspace/data-app run latency`
Expected: every check passes, the earlier 113 included. The `steps` section's searches ("Montparnasse", "Versailles", …) still select Areas. If an Area change now measures above 200 ms, compare with `main` before changing anything: the margin was already thin (130 to 195 ms), so use `superpowers:systematic-debugging`, and do not raise a limit.

- [ ] **Step 3: Update `docs/architecture.md`**

Add, in the existing sections and in the document's own style:
- The request `GET /api/streets`: what it returns, that it is cached like the others, that it is not warmed at startup, its measured sizes from Task 2.
- "Street search": the list is downloaded when the picker first opens; the index is built in slices in the browser; the search runs locally in two passes; the 50 ms limit and where it is tested.
- "Analytics": the origin `street-search`, and that the Street name is never sent.
- Under the public-site limits: the Street list holds a name, an Area code and a count, and nothing about one Sale.
- The script and worker sizes: the size that `minisearch` adds to the built script, read from the build output before and after.

- [ ] **Step 4: Final checks**

Run: `pnpm run typecheck && pnpm run test && cd scripts && uv run test_data_scripts.py`
Expected: all pass. Then `git status` must show no `sales.duckdb` and nothing under `data-raw/`.

- [ ] **Step 5: Commit, push the branch, open the pull request, and stop**

```bash
git add artifacts/data-app/e2e docs CLAUDE.md
git commit -m "Test the Street search for speed, and describe it"
git push -u origin street-search
gh pr create --title "Find Streets in the Area picker" --body-file <a file with the description>
```

The description states: what a Visitor can now do; the measured numbers (response size, index build time, slowest keystroke, slowest Area change); and the deployment note below. Do not merge.

**Deployment note for the user.** The production server reads `sales.duckdb` from a mounted folder (see "Coolify deployment" in `docs/architecture.md`). Canonical Street names reach production only when that file is rebuilt with the new build script and the application restarts. Both orders are safe: the old code works on the new file, and the new code works on the old file, with spelling variants shown as separate Streets until the rebuild. The recommended order is: rebuild and replace the file on the server, restart, then merge.
