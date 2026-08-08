# Third-party notices

This file lists third-party components whose code is **shipped to the browser**
as part of this site. The list is derived from the `sources` arrays in
`dist/**/*.js.map` after a production build — that is, from what actually ends up
in the bundle — rather than from `npm ls`, which also lists build-time tooling
that never reaches a user.

## Shipped at runtime

### Leaflet 1.9.4 — BSD 2-Clause "Simplified" License

<https://leafletjs.com/> · <https://github.com/Leaflet/Leaflet>

Used for the one map view (`Where Farming Pays`), which renders the ABARES AAGIS
region boundaries.

```
Copyright (c) 2010-2024, Volodymyr Agafonkin
Copyright (c) 2010-2011, CloudMade
All rights reserved.

Redistribution and use in source and binary forms, with or without modification, are
permitted provided that the following conditions are met:

   1. Redistributions of source code must retain the above copyright notice, this list of
      conditions and the following disclaimer.

   2. Redistributions in binary form must reproduce the above copyright notice, this list
      of conditions and the following disclaimer in the documentation and/or other materials
      provided with the distribution.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS" AND ANY EXPRESS
OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE IMPLIED WARRANTIES OF MERCHANTABILITY
AND FITNESS FOR A PARTICULAR PURPOSE ARE DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR
CONTRIBUTORS BE LIABLE FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR SERVICES; LOSS OF USE,
DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER
IN CONTRACT, STRICT LIABILITY, OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT
OF THE USE OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

## Fonts

**None.** The site uses the reader's own system font stack
(`-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Inter', Helvetica, Arial, sans-serif`
and a system monospace stack). No font file is downloaded, vendored or served, so
there is no font licence to record.

## Charts

**None.** Every chart on this site is hand-rolled SVG. There is no charting
library in the bundle — no D3, no Chart.js, no Recharts, no Plotly. A test in
`tests/hygiene.test.ts` fails the build if one is added.

## Map tiles (a service, not shipped code)

Basemap tiles are fetched at runtime from CARTO and are **not** redistributed by
this project. They are attributed in the map's own attribution control, as their
terms require:

- © [OpenStreetMap](https://www.openstreetmap.org/copyright) contributors —
  data under the [Open Database License](https://opendatacommons.org/licenses/odbl/)
- © [CARTO](https://carto.com/attributions) — basemap styling

## Data

Data licences are separate from the code licence and are not waivable by it. See
[ADDITIONAL-TERMS.md](./ADDITIONAL-TERMS.md). In short:

- **ABARES Farm Data Portal** (AAGIS/ADIS historical estimates) and the **AAGIS
  region boundaries** — © Commonwealth of Australia (ABARES, Department of
  Agriculture, Fisheries and Forestry), [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/),
  per <https://www.agriculture.gov.au/copyright>. Attribution appears in the site
  footer, the About panel and the JSON-LD, and must be preserved in any derived work.

## Build-time only (not shipped)

Vite, TypeScript, Vitest, jsdom and mapshaper are development dependencies. Their
code does not reach the browser and they are listed here only for completeness:
Vite (MIT), TypeScript (Apache-2.0), Vitest (MIT), jsdom (MIT), mapshaper (MPL-2.0).
