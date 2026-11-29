# Street search in the Area picker: specification

Agreed on 29 November 2026. The terms are defined in `CONTEXT.md`. The reason a Street has no figures is in `docs/adr/0008-street-narrows-the-sales-list-only.md`.

## What the Visitor gets

1. **One search box.** The box in the Area picker also finds Streets. Its label is "Find an area or a street", in English and French.
2. **Results.** Area results come first and match exactly as they do today. Up to 8 Streets follow, from the third typed character. A word that is only a street type ("rue", "av") does not count toward the three. A row reads "Rue Oberkampf · 11e". The row shows no count of Sales.
3. **Tolerance, for Streets only.** Case and accents are ignored. The street type is optional. A prefix matches while typing. Abbreviations match ("bd", "av", "st"). Words match in any order. A typing mistake is corrected. A leading house number is ignored. A number alone still finds an Arrondissement or a postcode.
4. **Ranking.** A match without a corrected mistake ranks above a match that needed one. Among equal matches, a Street in the current Area comes first, then the Street with more Sales.
5. **Choosing a Street** selects its Arrondissement (in Paris) or its Commune. The Area button shows the Area and the Street. The Sales list shows only that Street's Sales, with a button to remove the Street. Figures, charts and the map stay Area figures. The page does not scroll.
6. **Lifetime.** Any change of Area removes the Street. A change of property type or Period keeps it. If no Sale fits, the Sales list says so and offers the remove button.
7. **Links.** The Street is in the page address, for example `?arr=11&street=Rue+Oberkampf`. An unknown Street in a link is dropped silently.

## How it is built

1. **Data.** The build script writes one canonical name per street by expanding a fixed table of abbreviations, so "Rue Du Fbg St Antoine" and "Rue Du Faubourg Saint Antoine" become one Street. Names stay without accents.
2. **Server.** A new endpoint serves the list of Streets (about 24,700): name, Area code, count of Sales. The Sales list endpoint takes a `street` parameter and keeps its cap of 200 rows. The API contract is edited first. The new route is added to the response cache.
3. **Browser.** The download of the Street list starts when the Visitor first opens the picker. The index is built without blocking typing. The library is MiniSearch, accepted only if the measurement meets the limit.
4. **Limit.** A keystroke costs at most 50 ms of main-thread work, with no network request per keystroke. The latency test checks this. The 200 ms limit for a Selection change stays.
5. **Analytics.** Choosing a Street sends `select-area` with the origin `street-search`. The Street name is never sent. The typed text is never sent.

## Left out on purpose

- Highlighting the Street's Sales on the dot map.
- Accents in street names.
- Search by house number.
- Any figure for a Street.

## Deployment

The canonical names need a rebuild of the data file, locally and on the server. Old code runs correctly on the new file, and new code runs correctly on the old file (spelling variants then stay separate Streets). A merge to `main` deploys automatically, so the merge needs the user's agreement.
