# Contributing

Thanks for taking an interest.

## Copyright assignment is required

This project is dual-licensed: AGPL-3.0-or-later for everyone, and a separate
commercial licence for those who need one. That is only possible while a single
party holds the copyright in the whole work.

**By opening a pull request you assign copyright in your contribution to
Ben Richardson**, and confirm that you have the right to do so — that the work is
yours, and that no employer or client has a claim over it. Contributions that
cannot be assigned cannot be merged, however good they are.

Your contribution is then licensed back to you, and to everyone else, under the
AGPL like the rest of the project.

## Corrections about a number

This site is a re-presentation of the ABARES farm survey. If something here is
wrong:

- **If the survey estimate itself is what you disagree with**, ABARES is the
  authority. The figures come from a stratified sample of farms, and this site
  cannot correct the underlying estimate — a change here would be overwritten at
  the next data refresh. If you think an ABARES estimate is wrong, take it up
  with ABARES.
- **If ABARES is right and this site has misrepresented it** — a variable read
  from the wrong column, a region joined to the wrong polygon, a nominal figure
  presented as though it were real, a high-RSE cell drawn as a fact — that is a
  bug and it will be fixed. Use the Feedback link in the site footer or open an
  issue.

Please include the **region, the year and the variable name exactly as ABARES
spells it**, so the claim can be checked against the source CSV directly.

## Things that are easy to get wrong here

These have all bitten already and are pinned by tests. Please read before
changing the pipeline:

- **The rate-of-return series is used AS PUBLISHED and never re-derived.**
  `profit at full equity / capital` does not reproduce the published rate in
  20–56% of region-years depending on which capital denominator you pick. If you
  recompute it you will silently ship different numbers from ABARES.
- **`Rate of return ex. capital appreciation (%)` and
  `Rate of return inc. capital appreciation (%)` differ by four characters.**
  Matching on the wrong substring inverts the site's entire headline. Both names
  are pinned exactly, with a test asserting the `inc.` series exceeds the `ex.`
  series nationally over the long run.
- **The regional file has no industry dimension.** Every region is all-broadacre
  combined. There is no such thing as "beef profitability in the Riverina" in
  this data, and the UI must never imply there is.
- **Three NT regions start in 1992, not 1990.** Any indexed or rebased series
  must use each region's own first observed year, never an assumed 1990.
- **The size file ends in 2023 and the performance file in 2022**, while the
  regional and national files run to 2025. Never put them on a shared year axis
  without truncating deliberately and saying so.
- **`fdp-BySize-ByPerformance.csv` names its performance column `Size`**, with
  values `High`/`Middle`/`Low`. It is not a size. Read it carefully.
- **RSE can be negative in the source** where the estimate is negative, and
  reaches 125,042%. Always compare on the absolute value.

## Practical notes

- `npm test` must pass. It runs without any network access, against the
  committed JSON in `public/data/`.
- New parsing behaviour needs a test. **New gates must be proven to FAIL on the
  exact fault they claim to catch.** A gate measured somewhere other than where
  the failure lives is worse than no gate at all — see `tests/gates.test.ts` for
  the convention.
- Every first-party source file carries an SPDX header.
- Charts are hand-rolled SVG on purpose. Please do not add a charting library.
  Leaflet is the only runtime dependency and should stay that way.
- Please do not add analytics, trackers, or third-party fonts.
- If you change the RSE suppression thresholds, every chart on the site changes
  what it will and will not draw. Say so loudly in the pull request.
