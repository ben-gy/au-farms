# Farm Economics

**Thirty-six years of the ABARES broadacre farm survey, region by region: what the farming earned, what the land underneath it earned, and how far apart those two numbers have grown.**

🔗 **Live:** [https://au-farms.benrichardson.dev](https://au-farms.benrichardson.dev)

## What is this?

ABARES has surveyed Australian broadacre farms every year since 1990 through the Australian
Agricultural and Grazing Industries Survey (AAGIS), and publishes the results as 132 financial and
physical variables across 32 agricultural regions. It is one of the richest longitudinal datasets
about any Australian industry, and almost nobody reads it, because it ships as five long-format
CSVs with no interface.

This site reads all of it and does the one thing the publication does not: it separates what the
**farming** earned from what the **land** did.

Summed over 1990–2024, the average surveyed broadacre farm earned **$2,806,530** from farming and
**$8,469,530** from its land appreciating. Roughly three quarters of the long-run return to farm
capital has been the asset, not the activity. ABARES publishes both rate-of-return series — one
excluding capital appreciation, one including it — but never draws the decomposition, and the two
variable names differ by four characters.

The site is built to be argued with rather than believed. The finding is stated two independent
ways that agree (75.1% dollar-weighted; 70.4% from the gap between the published annual rates), the
eight years when land value **fell** are drawn as prominently as the years it rose, and both obvious
objections — "you only get that by starting in 1990" and "per-farm figures only rose because farms
got bigger" — are built in as controls rather than answered with a caveat. Neither survives: every
start year from 1990 to 2020 gives 73.4%–82.4%, and per hectare operated the land still ran 4.51×
against receipts 1.50×.

## Who is this for?

Farmers and farm consultants benchmarking their own AAGIS region against the other 31; rural
lenders and analysts who need the balance-sheet trend rather than the commodity-price story;
agricultural journalists and policy people who have met the "farm returns are really land" claim
and need to know whether it holds; and anyone who has wondered why farm land keeps getting more
expensive while farming does not obviously get more profitable.

It assumes no agricultural knowledge — every term has a definition one click away — but it does not
condescend about uncertainty.

## The thing that makes this different: it refuses to pretend

Every figure here is a **survey estimate**, not a census, and most data sites quietly plot such
estimates as facts. This one does not. The median relative standard error in the regional file is
**28%**; 54.3% of cells exceed ABARES' own "use with caution" threshold and 27.9% exceed its
"unreliable" threshold. Some region-years rest on as few as **five surveyed farms**.

So every value is placed in one of five evidence tiers, combining its error with its sample size,
and the tier changes how the mark is drawn:

| Tier | What it means | How it renders |
|---|---|---|
| Firm | read the number | full colour, solid |
| Fair | read the number, allow a margin | chroma pulled toward neutral, dashed outline |
| Weak | read the direction, not the number | outline only, `~` prefix, **excluded from every ranking, mean and total** |
| No basis | the survey cannot support a figure | fixed token size — position shown, magnitude never encoded |
| No estimate | ABARES published none | the line **breaks**; nothing is interpolated or zero-filled |

Uncertainty never touches hue and never touches lightness, because fading an uncertain region
toward white on a map reads as "low value" — the commonest uncertainty lie in published data
graphics. And where a difference between two estimates is smaller than the combined survey error,
the comparison mark is drawn neutral grey with the tooltip *"This difference is smaller than the
survey error — do not act on it."*

Unreliable estimates are never deleted. Suppressing them would leave a hole across northern
Australia that reads as "nothing happens there" rather than "we barely measure there."

## Data sources

| Source | What it provides | Update frequency |
|---|---|---|
| [ABARES Farm Data Portal](https://www.agriculture.gov.au/abares/data/farm-data-portal) — historical regional estimates | 132 variables × 32 AAGIS regions × 1990–2025 (150,498 cells) | Annual |
| ABARES Farm Data Portal — historical national estimates | Same variables by industry: All Broadacre, Beef, Cropping, Dairy, Mixed, Sheep, Sheep-Beef | Annual |
| ABARES Farm Data Portal — historical state estimates | 7 states × 7 industries | Annual |
| ABARES Farm Data Portal — estimates by size / by performance | Large/Medium/Small and High/Middle/Low performance thirds | Annual (ends 2023 / 2022) |
| ABARES AAGIS region boundaries (ASGS 2016 vintage) | The 32 real region polygons, with ABARES' Pastoral / Wheat-Sheep / High Rainfall zone classification | Static |

All of it is © Commonwealth of Australia (ABARES, DAFF) under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), per
[agriculture.gov.au/copyright](https://www.agriculture.gov.au/copyright).

**Scope, which the site restates on every view:** this is the broadacre survey plus dairy at
national and state level. Horticulture, sugar, cotton as an industry, poultry, pigs and vegetables
are not surveyed. Nothing here describes all of Australian agriculture, and the site never says
otherwise.

## Features

- **The Ledger** — the whole argument in one page: 35 settled years as paired signed columns
  (farming beside land), the two running totals, the eight years land went backwards, and a
  start-year control that re-bases the claim live so you can watch it survive. Plus the same ledger
  region by region, with 13 of 32 regions **excluded from the ranking and counted on the page**
  because their estimates are not firm enough to rank.
- **Two Engines** — the same decomposition, cut three ways: by industry (seven small multiples from
  the national file, the land's contribution filled ochre above the farming line and crimson below
  it wherever holding land *cost* that industry money), by agro-climatic zone, and by region.
- **Where Farming Pays** — the site's one choropleth, on the real 32-polygon AAGIS boundaries, with
  an exclude/include flip on identical geometry and an identical zero-anchored scale. Regions the
  survey cannot support are left grey rather than shaded a plausible colour.
- **The Field** — the physical farm underneath every dollar figure: hectares, tonnes and head, what
  the paddock grows, what it yields, and how much of the property is cropped at all.
- **Yield Trails** — every other view puts land and farming against *time*; this one puts them
  against *each other* and lets time be the path, one thread per region from its own first surveyed
  year to 2023–24.
- **The Mechanism** — five national quantities on one indexed baseline, with the per-hectare control
  that answers "this is just consolidation" rather than caveating it.
- **The Cost Gap** — what comes in, what goes straight back out, what the bill is made of, and where
  a region's cost structure genuinely differs from its peers — with the difference rule greying out
  any gap smaller than the combined survey error.
- **The Spread** — the averages stop describing anybody once you split the farms into size and
  performance groups. The land adds a broadly similar amount to every group; what separates them is
  the farming.

## Tech stack

- **Runtime:** Vanilla TypeScript — no framework
- **Build:** Vite 6
- **Testing:** Vitest (102 tests)
- **Maps:** Leaflet 1.9 + the real AAGIS shapefile, mapshaper-simplified. The only runtime dependency.
- **Charts:** hand-rolled SVG. No D3, no Chart.js — a test fails the build if one is added.
- **Hosting:** GitHub Pages (static, no backend)
- **Data:** a build-time pipeline committing JSON to `public/data/`, on a yearly cron matching
  ABARES' publication cycle

## Local development

```bash
npm install
npm run dev
npm test
npm run build
npm run preview
```

To refresh the data from ABARES (downloads ~28 MB and re-derives everything):

```bash
npm run data && npm run gates
```

## How it works

`pipeline/collect.mjs` downloads the five estimate CSVs and the AAGIS shapefile, and converts the
shapefile to web-sized GeoJSON with mapshaper — boundary geometry is never hand-authored.
`pipeline/parse.mjs` holds all the parsing and tiering logic and has **no dependencies and reads no
files**, so the test suite imports it directly. `pipeline/aggregate.mjs` writes five JSON files;
`pipeline/gates.mjs` runs 22 reconciliation gates and exits non-zero if any fails, so a bad refresh
cannot deploy.

The gates that matter are anchored on something the pipeline did not compute — the source CSV's own
rows, and the boundary file's own region list. One of them asserts a **failure**: the naive
profit-at-full-equity identity must keep failing in ≥30% of region-years, so that a future edit
cannot quietly "fix" the broken joint into a claim.

## Known limitations

- The regional file has **no industry dimension** — every region is all-broadacre combined. "Beef in
  the Kimberley" is a question this data cannot answer, and the site does not offer it. Industry
  appears only at national and state level.
- All dollars are **nominal**. The headline is a ratio of two series measured in the same year's
  dollars so inflation cancels out of it, but any single dollar figure should be read with its year
  in mind.
- The size and performance-third files end in **2023 and 2022** while everything else runs to 2025;
  they are never placed on a shared axis with the newer series without saying so.
- **2025 is provisional** — ABARES carries the farm population forward almost unchanged — so it is
  drawn hatched and excluded from every trend, mean, ranking and fitted line.
- Three NT regions start in **1992**, not 1990, and are indexed to their own first year.

## License

[GNU Affero General Public License v3.0 or later](./LICENSE), with an attribution
requirement added under section 7(b) — see [ADDITIONAL-TERMS.md](./ADDITIONAL-TERMS.md).

A separate commercial licence without the AGPL's source-disclosure obligations is
available on request: <hi@ben.gy>.

Third-party components keep their own licences — see [THIRD-PARTY-NOTICES.md](./THIRD-PARTY-NOTICES.md).
Data sources keep theirs, and their attribution requirements are listed in the site's
own About panel and footer.
