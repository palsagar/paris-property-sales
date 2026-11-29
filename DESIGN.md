---
name: Paris & Suburbs Property Sales
description: A calm tool for reading public records of home sales. Zinc neutrals, one green accent, one sans family, and the price colour scale as the only loud colour.
colors:
  background: "oklch(0.972 0.004 240)"
  surface: "oklch(0.995 0.002 240)"
  sunken: "oklch(0.945 0.006 245)"
  text: "oklch(0.245 0.02 255)"
  text-muted: "oklch(0.47 0.02 255)"
  border: "oklch(0.905 0.006 245)"
  border-control: "oklch(0.62 0.014 250)"
  primary: "oklch(0.42 0.075 165)"
  on-primary: "oklch(0.985 0.01 165)"
  rise: "oklch(0.43 0.15 25)"
  fall: "oklch(0.4 0.12 258)"
typography:
  display:
    fontFamily: Public Sans Variable
    fontSize: 30px
    fontWeight: 650
    lineHeight: 1.15
  headline:
    fontFamily: Public Sans Variable
    fontSize: 24px
    fontWeight: 650
  title:
    fontFamily: Public Sans Variable
    fontSize: 18px
    fontWeight: 650
  body:
    fontFamily: Public Sans Variable
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.6
  label:
    fontFamily: Public Sans Variable
    fontSize: 14px
    fontWeight: 500
rounded:
  sm: 4px
  md: 6px
  lg: 8px
spacing:
  unit: 4px
components:
  button-outline:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.text}"
    rounded: "{rounded.lg}"
    height: 40px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.lg}"
    height: 48px
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.lg}"
---

## Overview

**Creative North Star: "The land registry counter"**

The site follows the design guidance of [Impeccable](https://github.com/pbakaus/impeccable) for a tool that people operate: standard controls, stable density, and restraint. A Visitor should know where everything is before noticing the style. The tokens live in `artifacts/data-app/src/index.css`, and that file is the source of truth for the values above. The dark theme has its own values there.

**Key Characteristics:**
- One sans family for headings, labels, text and figures.
- Cool zinc-grey surfaces, after the roofs of Paris.
- One accent, the dark green of Paris street furniture, for actions and the current choice.
- The price colour scale is the signature: the same nine steps colour the map, the ranking bars, the heat map and the list of Sales.
- Flat panels with a hairline border. Only what floats has a shadow.

## Colors

### Primary
The dark green (`primary`) marks the one main action of a view, the current choice in a set of pills or tiles, links, the focus ring and the trend line. It never decorates.

### Secondary
Red (`rise`) and blue (`fall`) mark a Change. They always come with an arrow and a sign.

### Tertiary
The price scale runs from pale yellow (cheap) to deep purple (dear) in nine steps (`lib/colour-scale.ts`). The dark theme stops at magenta, so every step keeps 3:1 against the panel.

### Neutral
`background` is the page, `surface` is a panel or a control, and `sunken` is a track or a hover. `border` parts content, and `border-control` (3:1 on a panel) outlines a control.

### Named Rules
**The Price Colour Rule.** A saturated colour on the page is a price or a Change. Nothing else is saturated, so the accent stays dark and quiet.

## Typography

**Display Font:** Public Sans Variable, served by the site itself
**Body Font:** Public Sans Variable
**Label/Mono Font:** none. Figures use tabular numerals of the same family (`.font-num`).

**Character:** A plain public-service sans. Weight and size carry the hierarchy.

### Hierarchy
- **Display** (30 px, weight 650): the page headline and the name of the selected Area. The lead figure is 36 px.
- **Headline** (24 px, 650): section headings.
- **Title** (18 px, 650): panel titles.
- **Body** (16 px, 400): prose, at most about 70 characters a line.
- **Label** (14 px, 500): controls and table cells. 13 px for notes, 12 px for axis and column labels.

The sizes are fixed. They do not scale with the width of the screen.

## Layout

One centred column, at most 1440 px wide. Sections are parted by space, 48 to 56 px, and a heading sits closer to its own content than to the section above. The key figures share one band of cells parted by hairlines. Spacing uses a 4 px unit.

## Elevation & Depth

Panels are flat. Depth says "this floats above the page" and nothing else.

### Shadow Vocabulary
- `shadow-md`: popovers, tooltips and the map readout.
- `shadow-lg`: the Selection sheet on a phone.

## Shapes

8 px corners on panels, buttons and fields, 6 px on the options of a segmented control, and 4 px on chips. No element has a bar of colour down one side.

## Components

### Buttons
Three kinds (`components/ui-bits.tsx`): outline for secondary actions, a ghost icon button, and the accent fill for the one main action of a sheet. 40 px high with a mouse, 44 px on a touch screen.

### Chips
A Change chip holds an arrow icon, the signed percentage and its tint.

### Cards / Containers
A panel has a title, one line of description, its own controls, and a CSV button. A panel never sits inside another panel.

### Inputs / Fields
A segmented control is a sunken track, and the chosen option is a raised surface with an outline. A field button shows a label and its current value, and opens a picker.

### Navigation
The Selection bar is pinned to the top. A breadcrumb shows where the selected Area sits.

### Map
The figures of the Area under the pointer show in a readout fixed in a corner of the map. The readout moves to the other corner when the pointer comes near it. No tooltip follows the pointer.

## Do's and Don'ts

### Do:
- **Do** use a colour role from `index.css`, never a raw colour, in a component.
- **Do** set figures in tabular numerals with `.font-num`.
- **Do** show a state for hover, focus, pressed, disabled, loading and error on every control.
- **Do** keep motion to state changes of 150 to 250 ms, and keep the reduced-motion path.

### Don't:
- **Don't** add a second font family, a serif heading or a monospace figure.
- **Don't** use the accent for decoration, or a saturated colour for anything that is not a price or a Change.
- **Don't** put a card inside a card, or give a panel a shadow.
- **Don't** cover the map with a tooltip that follows the pointer.
- **Don't** use a text character as an icon. Icons come from Lucide.
