import { test } from "node:test";
import assert from "node:assert/strict";
import type { Street } from "@workspace/api-client-react";
import type { Area } from "./areas";
import { buildStreetIndex, searchStreets, streetArea, streetKey, streetWords, typedWords } from "./street-search";

const S = (name: string, where: number | string, sales: number): Street =>
  typeof where === "number" ? { name, arrondissement: where, commune: null, sales } : { name, arrondissement: null, commune: where, sales };
const STREETS = [
  S("Rue Oberkampf", 11, 300), S("Rue De Rivoli", 1, 200), S("Rue De Rivoli", 4, 250), S("Bd Voltaire", 11, 400),
  S("Av Jean Jaures", 19, 500), S("Av Jean Jaures", "93048", 90), S("Rue Du Faubourg Saint Antoine", 11, 460),
  S("Rue De L Odeon", 6, 80), S("Rue Victor Hugo", "93048", 70), S("Rue Victor Hugo", "92044", 150),
  S("Rue Du 11 Novembre", "94028", 30), S("Rue La Fayette", 9, 220), S("Rue De La Cite", 4, 40),
];
const index = await buildStreetIndex(STREETS);
const names = (typed: string, area: Area = { kind: "paris" }) => searchStreets(index, typed, area).map(streetKey);

test("streetWords writes short forms in full and drops small words", () => {
  assert.deepEqual(streetWords("Bd Voltaire"), ["boulevard", "voltaire"]);
  assert.deepEqual(streetWords("rue du fbg st-antoine"), ["rue", "faubourg", "saint", "antoine"]);
  assert.deepEqual(streetWords("Rue de l'Odéon"), ["rue", "odeon"]);
  assert.deepEqual(streetWords("Rue Ste Anne"), ["rue", "sainte", "anne"]);
  assert.deepEqual(streetWords("Rivoli,"), ["rivoli"]);
  // "Des Pres" are meadows, not a President.
  assert.deepEqual(streetWords("Rue Du Moulin Des Pres"), ["rue", "moulin", "pres"]);
});

test("typedWords needs three characters besides the street type", () => {
  assert.equal(typedWords("ob"), null);
  assert.equal(typedWords("rue ob"), null);
  assert.equal(typedWords("av"), null);
  assert.equal(typedWords("rue de la"), null);
  assert.equal(typedWords(""), null);
  assert.deepEqual(typedWords("rue obe"), ["rue", "obe"]);
  // The characters count as typed, before a short form is written in full.
  assert.equal(typedWords("st"), null);
  assert.equal(typedWords("dr"), null);
  assert.equal(typedWords("rue st"), null);
  assert.deepEqual(typedWords("st a"), ["saint", "a"]);
  // Only the first word can be the street type that does not count: "Cité" in "Rue de la Cité" counts.
  assert.deepEqual(typedWords("rue de la cite"), ["rue", "cite"]);
  assert.notEqual(typedWords("rue de la terrasse"), null);
  assert.equal(typedWords("cite"), null);
});

test("typedWords drops a house number in front of words, and keeps a number alone", () => {
  assert.deepEqual(typedWords("12 rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("12 bis rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("12, rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("12 bis, rue de rivoli"), ["rue", "rivoli"]);
  assert.deepEqual(typedWords("75011"), ["75011"]);
  assert.equal(typedWords("11"), null);
});

test("finds a Street by a prefix, without its type, without accents and in any word order", () => {
  assert.deepEqual(names("oberk"), ["11:Rue Oberkampf"]);
  assert.deepEqual(names("ODÉON"), ["6:Rue De L Odeon"]);
  assert.deepEqual(names("jaures jean", { kind: "arr", arr: 19 })[0], "19:Av Jean Jaures");
  assert.deepEqual(names("bd voltaire"), ["11:Bd Voltaire"]);
  assert.deepEqual(names("fbg st antoine"), ["11:Rue Du Faubourg Saint Antoine"]);
  assert.deepEqual(names("rue de la cite"), ["4:Rue De La Cite"]);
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
