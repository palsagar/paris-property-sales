# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Home buyers and residents of Paris and its suburbs. They are not analysts. They come with one question at a time: what flats sell for in their quartier, whether the next area is cheaper, whether prices rose or fell, and which sales happened on their street. They use a laptop at home or a phone on the move, in English or in French.

## Product Purpose

The site shows what homes in Paris and its suburbs have sold for, and how prices moved, from the DVF open data of the French tax administration. A Visitor chooses a Selection (a property type, an Area and a Period), and every panel of the one page describes the Sales in it.

## Positioning

A plain reading of public records. The site describes past Sales and never gives a Valuation of one home (`docs/adr/0005-no-valuation.md`). It has no login, no advertising and no lead form.

## Operating Context

One long page: the Selection bar stays pinned, the key figures answer first, then the map and the ranking compare Areas, then the trend, the distributions and the list of Sales. The URL holds the Selection, so a link reproduces a view.

## Capabilities and Constraints

- The data changes only with a DVF release, about twice a year.
- A median needs at least 5 Sales. Below that the site says "Too few sales".
- Search engines stay blocked, as the DVF reuse conditions require (`docs/adr/0006-public-site-limits.md`).
- Each Selection change costs at most 200 ms of work on a mid-range machine. Choosing a Street costs at most 250 ms, because it changes the Area and the view of the map in one action. A keystroke in the search box costs at most 50 ms and sends no request. The `latency` test measures both.
- Every visible text exists in English and in French (`src/lib/i18n`). The terms are in `CONTEXT.md`.

## Brand Commitments

The site is one person's public project. It names its source, its rules and its limits on the page.

## Product Principles

1. The answer comes first, then the comparison.
2. The controls answer at once, and the panels change together, so one Area's figures never show under another Area's name.
3. A figure always carries its Period and its number of Sales.
4. Colour means price. The price scale is the only loud colour on the page.
5. The map is a tool to point with. Nothing may cover the place the Visitor looks at.

## Accessibility & Inclusion

WCAG 2.2 AA. Every control works with the keyboard and has a 44 px target on a touch screen. A Change is shown with an arrow, a sign and a colour. The page honours reduced motion, prints in the light theme, and fits a 375 px screen without sideways scrolling.
