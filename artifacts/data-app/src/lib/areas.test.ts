import { test } from "node:test";
import assert from "node:assert/strict";
import { areaChange, areaParams, featureArea, featureId, featureState, groupOfArea, keepInSameArea, keepInSameSelection, pointArea, saleArea, searchScore, searchValue, arrSearchTerms, arrPostcode } from "./areas";

test("areaParams gives the request parameter of each kind", () => {
  assert.deepEqual(areaParams({ kind: "paris" }), {});
  assert.deepEqual(areaParams({ kind: "department", id: "92" }), { department: "92" });
  assert.deepEqual(areaParams({ kind: "arr", arr: 5 }), { arrondissement: 5 });
  assert.deepEqual(areaParams({ kind: "q", id: "7510101" }), { quartier: "7510101" });
  assert.deepEqual(areaParams({ kind: "commune", id: "93066" }), { commune: "93066" });
});

test("groupOfArea reads the first two characters of the code", () => {
  assert.equal(groupOfArea({ kind: "arr", arr: 3 }), "paris");
  assert.equal(groupOfArea({ kind: "department", id: "94" }), "94");
  assert.equal(groupOfArea({ kind: "commune", id: "93066" }), "93");
  assert.equal(groupOfArea({ kind: "commune", id: "78646" }), "major");
});

test("featureArea and featureId read each kind of feature", () => {
  const arr = { arr: 7, name: "7e" };
  const q = { arr: 7, id: "7510701", name: "Q" };
  const c = { id: "92012", name: "C", group: "92" as const };
  assert.deepEqual(featureArea(arr), { kind: "arr", arr: 7 });
  assert.deepEqual(featureArea(q), { kind: "q", id: "7510701" });
  assert.deepEqual(featureArea(c), { kind: "commune", id: "92012" });
  assert.deepEqual([arr, q, c].map(featureId), ["7", "7510701", "92012"]);
});

test("featureState follows the selected Area", () => {
  const arr7 = { arr: 7, name: "7e" };
  const arr8 = { arr: 8, name: "8e" };
  const q = { arr: 7, id: "7510701", name: "Q" };
  const c92 = { id: "92012", name: "A", group: "92" as const };
  const c93 = { id: "93066", name: "B", group: "93" as const };

  for (const f of [arr7, q, c92, c93]) assert.deepEqual(featureState(f, { kind: "paris" }), { selected: false, focus: true });

  const dept = { kind: "department", id: "92" } as const;
  assert.deepEqual(featureState(c92, dept), { selected: true, focus: true });
  assert.deepEqual(featureState(c93, dept), { selected: false, focus: false });

  const commune = { kind: "commune", id: "93066" } as const;
  assert.deepEqual(featureState(c93, commune), { selected: true, focus: true });
  assert.deepEqual(featureState(c92, commune), { selected: false, focus: false });

  const quartier = { kind: "q", id: "7510701" } as const;
  assert.deepEqual(featureState(q, quartier), { selected: true, focus: true });
  assert.deepEqual(featureState(arr7, quartier, 7), { selected: false, focus: true });
  assert.deepEqual(featureState(arr8, quartier, 7), { selected: false, focus: false });
});

test("searchValue finds names without accents and old names", () => {
  assert.ok(searchValue("Créteil", "94028").includes("creteil"));
  assert.ok(searchValue("Évry-Courcouronnes", "91228").includes("evry"));
  assert.ok(searchValue("Saint-Denis", "93066").includes("pierrefitte"));
  assert.ok(searchValue("L'Île-Saint-Denis", "93039").includes("ile-saint-denis"));
});

test("saleArea gives a Paris Sale its Arrondissement and a Commune Sale its Commune", () => {
  assert.deepEqual(saleArea({ arrondissement: 5, commune: null, communeName: null }), { id: "5", label: "5e", area: { kind: "arr", arr: 5 } });
  assert.deepEqual(saleArea({ arrondissement: null, commune: "99001", communeName: "Ville" }), { id: "99001", label: "Ville", area: { kind: "commune", id: "99001" } });
});

test("pointArea gives the Area recorded on a Sale, at each map level", () => {
  const paris = { arrondissement: 5, commune: null, quartier: "7510501" };
  const commune = { arrondissement: null, commune: "99001", quartier: null };
  assert.deepEqual(pointArea(paris, "arr"), { kind: "arr", arr: 5 });
  assert.deepEqual(pointArea(paris, "quartier"), { kind: "q", id: "7510501" });
  assert.deepEqual(pointArea({ ...paris, quartier: null }, "quartier"), { kind: "arr", arr: 5 });
  assert.deepEqual(pointArea(commune, "arr"), { kind: "commune", id: "99001" });
  assert.deepEqual(pointArea(commune, "quartier"), { kind: "commune", id: "99001" });
});

test("keepInSameArea keeps the previous data only while the Area stays the same", () => {
  const query = (params: object) => ({ queryKey: ["/api/sales/summary", params] });
  const commune = { propertyType: "all", commune: "99001" };
  assert.equal(keepInSameArea(commune)("old", query({ propertyType: "Maison", commune: "99001", from: "2024-01-01" })), "old");
  assert.equal(keepInSameArea({ propertyType: "all" })("old", query({ propertyType: "Maison" })), "old");
  assert.equal(keepInSameArea(commune)("old", query({ propertyType: "all" })), undefined);
  assert.equal(keepInSameArea({ propertyType: "all" })("old", query(commune)), undefined);
  assert.equal(keepInSameArea({ arrondissement: 5 })("old", query({ arrondissement: 6 })), undefined);
  assert.equal(keepInSameArea({ arrondissement: 5 })("old", query({ quartier: "7510501" })), undefined);
  assert.equal(keepInSameArea({ department: "92" })("old", query({ department: "93" })), undefined);
  assert.equal(keepInSameArea(commune)(undefined, undefined), undefined);
});

test("keepInSameSelection keeps the previous data only while the whole Selection stays the same", () => {
  const query = (params: object) => ({ queryKey: ["/api/sales/trend", params] });
  const f = { propertyType: "all", arrondissement: 11, from: "2024-01-01" };
  assert.equal(keepInSameSelection(f)("old", query({ ...f, granularity: "month" })), "old");
  assert.equal(keepInSameSelection(f)("old", query({ ...f, propertyType: "Maison" })), undefined);
  assert.equal(keepInSameSelection(f)("old", query({ ...f, from: undefined })), undefined);
  assert.equal(keepInSameSelection(f)("old", query({ ...f, arrondissement: 12 })), undefined);
});

test("an Arrondissement is found by its ordinal, number, postcode and name, and ranks first for its number", () => {
  const arr = (n: number, name: string) => searchValue(`${n === 1 ? "1er" : `${n}e`} arrondissement`, arrPostcode(n), arrSearchTerms(n, name));
  const a11 = arr(11, "Popincourt");
  for (const typed of ["11e", "11th", "75011", "popincourt", "11"]) assert.ok(searchScore(a11, typed) > 0, typed);
  assert.equal(searchScore(arr(10, "Entrepôt"), "11"), 0);
  assert.equal(searchScore(arr(16, "Passy"), "75116"), 1);
  assert.equal(searchScore(arr(1, "Louvre"), "1st"), 1);
  // A Quartier of the 10e has an id that holds "11", but the 11e starts with it, so it scores higher.
  assert.ok(searchScore(a11, "11") > searchScore(searchValue("Hôpital-Saint-Louis", "7511003"), "11"));
});

test("searchScore needs every typed word in the name, and takes no loose fuzzy match", () => {
  const stMaur = searchValue("Saint-Maur-des-Fossés", "94068");
  assert.equal(searchScore(stMaur, "saint maur"), 2);
  assert.equal(searchScore(stMaur, "Saint-Maur"), 2);
  assert.equal(searchScore(stMaur, "fossés"), 1);
  assert.equal(searchScore(searchValue("Évry-Courcouronnes", "91228"), "evry"), 2);
  assert.equal(searchScore(searchValue("Ville-d'Avray", "92077"), "evry"), 0);
  assert.equal(searchScore(searchValue("Saint-Germain-l'Auxerrois", "7510101"), "saint maur"), 0);
  assert.equal(searchScore(searchValue("Quinze-Vingts", "7511201"), "zzzz"), 0);
});

test("searchScore accepts a curly apostrophe", () => {
  const lhay = searchValue("L'Haÿ-les-Roses", "94038");
  assert.equal(searchScore(lhay, "l’hay"), 2);
  assert.equal(searchScore(lhay, "l'hay"), 2);
});

test("searchScore accepts St and Ste for Saint and Sainte", () => {
  assert.equal(searchScore(searchValue("Saint-Maur-des-Fossés", "94068"), "st maur"), 2);
  assert.equal(searchScore(searchValue("Saint-Denis", "93066"), "st denis"), 3);
  assert.equal(searchScore(searchValue("Sainte-Marguerite", "7511102"), "ste marguerite"), 3);
  assert.equal(searchScore(searchValue("Saint-Denis", "93066"), "ste denis"), 0);
});

test("searchScore ranks an exact name above a name that starts with the text, and that above a plain match", () => {
  const commune = searchValue("Saint-Denis", "93066");
  const department = searchValue("Seine-Saint-Denis", "93");
  assert.equal(searchScore(commune, "Saint-Denis"), 3);
  assert.equal(searchScore(commune, "saint denis"), 3);
  assert.equal(searchScore(department, "Saint-Denis"), 1);
  assert.equal(searchScore(searchValue("Saint-Germain-en-Laye", "78551"), "Saint-Germain"), 2);
  assert.equal(searchScore(searchValue("Saint-Germain-en-Laye", "78551"), "Saint-Germain-en-Laye"), 3);
  assert.equal(searchScore(searchValue("Créteil", "94028"), "creteil"), 3);
  assert.equal(searchScore(searchValue("Évry-Courcouronnes", "91228"), "evry"), 2);
});

test("a click on the selected Area clicks it off, back to Paris", () => {
  assert.deepEqual(areaChange({ kind: "arr", arr: 5 }, { kind: "arr", arr: 5 }), { area: { kind: "paris" }, rank: "paris", street: undefined });
  assert.deepEqual(areaChange({ kind: "paris" }, { kind: "commune", id: "92012" }), { area: { kind: "commune", id: "92012" }, rank: "92", street: undefined });
});

test("a dot click on the selected Area keeps it, so a double-click does not undo the selection", () => {
  assert.deepEqual(areaChange({ kind: "arr", arr: 17 }, { kind: "arr", arr: 17 }, false), {});
  assert.deepEqual(areaChange({ kind: "paris" }, { kind: "q", id: "7511701" }, false), { area: { kind: "q", id: "7511701" }, rank: "paris", street: undefined });
});

test("a change of Area removes the Street", () => {
  const change = areaChange({ kind: "arr", arr: 11 }, { kind: "q", id: "7511101" });
  assert.ok("street" in change && change.street === undefined);
  // Applied as a patch, it clears the Street of the view.
  assert.equal({ street: "Rue Oberkampf", ...change }.street, undefined);
});
