# Site Plan: Farm Economics

## Overview
- **Name:** Farm Economics
- **Repo name:** au-farms
- **Tagline:** Thirty-six years of the ABARES broadacre farm survey, region by region: what the farming earned, what the land underneath it earned, and how far apart those two numbers have grown.

### Naming Convention
Plain topic name, no country code. The country lives in the index entry's `country: "AU"` field,
which lab.benrichardson.dev renders as a flag.

## Target Audience
Farmers and farm consultants benchmarking their own AAGIS region against the other 31; rural
lenders and agricultural analysts who need the balance-sheet trend rather than the commodity-price
story; agricultural journalists and policy advisers deciding whether the "farm returns are really
land" claim holds up; and the general reader who has noticed farmland getting more expensive
without farming obviously getting more profitable.

Split roughly evenly between desktop (analysts, consultants, at a spreadsheet) and phone (farmers,
journalists). Numerate, domain-literate on one side and domain-naive on the other, so every term is
one click from a definition but nothing is dumbed down. Both halves will abandon the site the moment
it presents a five-farm estimate with the same confidence as a 170-farm one.

## Value Proposition
ABARES publishes both rate-of-return series — one excluding capital appreciation, one including it
— in adjacent rows of a CSV, and never draws the difference. That difference is the entire economics
of Australian broadacre farming for a generation, and nothing public shows it. This site does, and
then hands the reader the tools to attack it.

## Data Sources
| Source | URL | What it provides | Update frequency | Auth required? |
|--------|-----|-------------------|-----------------|----------------|
| ABARES Farm Data Portal — regional historical | agriculture.gov.au/sites/default/files/documents/fdp-regional-historical.csv | 132 variables × 32 AAGIS regions × 1990–2025; 150,498 cells with RSEs | Annual | No |
| ABARES Farm Data Portal — national historical | …/fdp-national-historical.csv | Same variables by industry (All Broadacre, Beef, Cropping, Dairy, Mixed, Sheep, Sheep-Beef) | Annual | No |
| ABARES Farm Data Portal — state historical | …/fdp-state-historical.csv | 7 states × 7 industries | Annual | No |
| ABARES Farm Data Portal — by size / by performance | …/fdp-performance-by-size.csv, …/fdp-BySize-ByPerformance.csv | Large/Medium/Small; High/Middle/Low thirds. **Ends 2023 / 2022** | Annual | No |
| ABARES AAGIS region boundaries | …/aagis_asgs16v1_g5a.shp_.zip | 32 real polygons + ABARES' own Pastoral / Wheat-Sheep / High Rainfall zone field | Static | No |

All CC BY 4.0 per agriculture.gov.au/copyright. All on stable static paths — no rotating asset ids,
which is why this source was chosen over the ABARES fisheries and forestry workbooks.

## Key Features (as built)
1. **The Ledger** — the decomposition itself: 35 settled years as paired signed columns, the two
   running totals, the eight negative-appreciation years, a start-year control that re-bases the
   claim live, and the same ledger region by region with its ranking exclusions counted on the page.
2. **Two Engines** — the same decomposition cut by industry (7 small multiples), by agro-climatic
   zone, and by region, so "who is this actually true of?" gets an answer rather than an average.
3. **Where Farming Pays** — the single choropleth on real AAGIS boundaries, exclude/include flip on
   identical geometry and an identical zero-anchored scale.
4. **The Field** — the physical farm: hectares, tonnes, head, crop mix and yields.
5. **Yield Trails** — land value against receipts with time as the path, one thread per region.
6. **The Mechanism** — five national quantities on one indexed baseline, with the per-hectare control.
7. **The Cost Gap** — receipts against costs, what the bill is made of, and where a region's cost
   structure genuinely differs, with the difference rule applied to every comparison.
8. **The Spread** — size and performance thirds, showing the land adds a similar amount to every
   group and the farming is what separates them.
9. **A five-tier evidence system** applied to every mark on every view, and never switchable off.

**Note on how this differed from the design phase.** The view set was specified up front by a
design-synthesis pass (waterfall / cumulative area / choropleth / matrix / trellis / indexed fan /
dumbbell / beeswarm). A tooling mistake meant the eight implementation agents each received an empty
spec and designed their own view instead. The result is a *better balanced* set than the original —
the original had two matrix-shaped views and no physical-production view, and two of its proposals
would have duplicated each other — but it is not the set the design phase chose, and this file
records the built set rather than the planned one.

## Style Direction
**Tone:** professional / practical — a working paper ledger, not a dashboard.
**Colour palette:** warm paper (#FAF8F3) with two semantic hues that own the site's whole argument —
teal #14706B for *what the farming earned* and ochre #B8791F for *what the land appreciated* —
plus crimson #A32C1E strictly for below-zero and graphite for money leaving. Earth tones because
the audience is agricultural; two hues because the site makes exactly one comparison. A deliberate
property for colour-blind readers: ochre never appears below zero and crimson never above it, so
hue is always redundant with position.
**UI density:** balanced. Data-dense charts, generous reading measure for the prose that frames them.
**Dark/light theme:** light. Civic, practical, frequently read outdoors on a phone.
**Reference sites for tone:** ABS data explorer for restraint; the Financial Times' better data
pieces for making a decomposition feel inevitable rather than asserted.

## Technical Architecture
- **Stack:** Vanilla TypeScript + Vite
- **Data strategy:** pipeline — **yearly cron** (`41 19 9 12 *`), matching ABARES' annual December
  release. Anything faster would re-download 28 MB to find nothing changed.
- **Key libraries:** Leaflet 1.9 (the only runtime dependency), mapshaper at build time. Charts are
  hand-rolled SVG; a test fails the build if a charting library is added.

## Layout
Sticky header + word-only nav tabs. One view per screen, chart full-bleed inside its own
`overflow-x: auto` scroller. Persistent furniture is minimal: the scope line, the evidence key, and
the region selection. Region dossier as a right-hand drawer (full width on mobile), shared by all
eight views so a click on a polygon, a swarm dot, a matrix row and a trellis tile all land in the
same place with the same numbers. Sticky footer.

## Visualization Strategy
Eight views, eight genuinely distinct forms, each answering a named question:

- **Waterfall (The Ledger)** — *where does every dollar go?* Chosen over a Sankey because a Sankey
  needs non-negative conserved flows and both farm business profit and stock buildup go negative;
  a Sankey would require silent clamping.
- **Dual cumulative area + signed column strip (Two Engines)** — *how many dollars from each engine,
  and was the land ever going backwards?* Deliberately NOT stacked: stacking would swallow the eight
  negative years, which are the finding's own counterweight.
- **Choropleth (Where Farming Pays)** — *where does farming earn its own capital?* Exactly one map;
  the exclude/include flip carries the contrast on identical geometry and an identical zero-anchored
  domain. Zero-anchored, never quantile — quantile classing would put the meaningful line wherever
  the data happened to fall.
- **Matrix heatmap (The Field)** — *is the land boom one national event or 32 local ones?* The
  answer is visible as near-solid columns in 1990–93 and 2010–13. A third *evidence* layer turns the
  same matrix into a map of where the survey is thin.
- **Small-multiple log–log connected scatter (Yield Trails)** — *did land value and the income it
  produces come apart?* Per hectare, which is itself the answer to the consolidation objection.
- **Indexed log-axis line fan (The Mechanism)** — *what happened to income, debt and farm numbers?*
  A log axis is mandatory: on a linear axis the farm-count series is a flat line at the bottom.
- **Dumbbell gap chart (Cost Gap)** — *which cost lines is this region distinctive on?* A flat
  sorted list, explicitly NOT a treemap or icicle, because the expense list in the source is flat
  and any hierarchy would be invented.
- **Paired beeswarm (The Spread)** — *is "about 1%" an average hiding a tail, and is the ranking
  between regions even real?* Error bands behind each dot make the answer to the second question
  mostly "no".

**Deliberately not built:** a bump/rank chart of the 32 regions (with a median 28% RSE the crossings
would be manufactured from noise and rendered as crisp lines); a violin or ridgeline of within-region
farm distributions (the file holds region-level estimates, not microdata); a pie of "75/25" (it is
path-dependent and amputates the eight negative years); any dual-axis chart; a composite "farm health
score" (a composite launders uncertainty by blending precise and imprecise inputs into one confident
number).
