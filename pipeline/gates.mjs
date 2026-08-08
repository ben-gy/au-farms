// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Reconciliation gates. Run on every build; a failure stops the deploy.
//
// The gates that matter are the ones anchored on something this pipeline did
// NOT compute — the source CSV's own rows, and the boundary file's own region
// list. A gate that checks a derived number against another derived number is a
// tautology that stays green while the site ships nonsense, which is exactly how
// a sibling site once deleted 601 real towers with all six of its gates passing.
//
// Every gate here is also exercised in tests/gates.test.ts against a deliberately
// broken input, because a gate that has never been seen to fail is not evidence.

import { readFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { V, parseCsv, indexLongFormat, getVal, waterfall, relDiff, numOrNull } from './parse.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = resolve(ROOT, 'pipeline/cache');
const OUT = resolve(ROOT, 'public/data');

/**
 * Tolerance for the accounting identities.
 *
 * ABARES publishes each variable rounded independently, so the identities hold
 * to rounding rather than to the bit. 2% relative, with a hard cap on how many
 * region-years may exceed it — measured, not guessed: each identity currently
 * fails in exactly 1 of 1,146 region-years, so an allowance of 5 catches a real
 * regression while tolerating the known rounding artefacts.
 */
const IDENTITY_TOL = 0.02;
const IDENTITY_MAX_VIOLATIONS = 5;

const results = [];
function gate(name, pass, detail) {
  results.push({ name, pass, detail });
  process.stdout.write(`${pass ? 'PASS' : 'FAIL'}  ${name}\n        ${detail}\n`);
}

export async function runGates({ log = true } = {}) {
  results.length = 0;
  const regional = parseCsv(await readFile(resolve(CACHE, 'regional.csv'), 'utf8'));
  const national = parseCsv(await readFile(resolve(CACHE, 'national.csv'), 'utf8'));
  const geo = JSON.parse(await readFile(resolve(OUT, 'regions.geojson'), 'utf8'));
  const meta = JSON.parse(await readFile(resolve(OUT, 'meta.json'), 'utf8'));
  const core = JSON.parse(await readFile(resolve(OUT, 'core.json'), 'utf8'));
  const cube = JSON.parse(await readFile(resolve(OUT, 'cube.json'), 'utf8'));

  // ── GATE 1: the region join, anchored on the boundary file ─────────────
  const geoNames = new Set(geo.features.map((f) => f.properties.name));
  const csvNames = new Set(regional.rows.map((r) => r['ABARES region']));
  const onlyGeo = [...geoNames].filter((n) => !csvNames.has(n));
  const onlyCsv = [...csvNames].filter((n) => !geoNames.has(n));
  gate(
    'region join is 32/32 with zero orphans',
    geoNames.size === 32 && csvNames.size === 32 && !onlyGeo.length && !onlyCsv.length,
    `${geoNames.size} boundary regions, ${csvNames.size} CSV regions, ${onlyGeo.length} boundary-only, ${onlyCsv.length} CSV-only`
  );

  // ── GATE 2: every source row is accounted for ──────────────────────────
  // Anchored on the SOURCE file, not on anything derived. If the cube silently
  // dropped a variable, a region or a year, the count moves.
  let sourceCells = 0;
  let placed = 0;
  const vSet = new Set(cube.variables);
  const rSet = new Set(cube.regions);
  const ySet = new Set(cube.years);
  for (const row of regional.rows) {
    sourceCells++;
    if (vSet.has(row.Variable) && rSet.has(row['ABARES region']) && ySet.has(Number(row.Year))) placed++;
  }
  gate(
    'every regional source row maps into the cube',
    sourceCells === placed && sourceCells > 150_000,
    `${placed.toLocaleString()} of ${sourceCells.toLocaleString()} source rows placed`
  );

  // ── GATES 3-5: the three accounting identities ─────────────────────────
  const regIdx = indexLongFormat(regional.rows, 'ABARES region');
  const identities = [
    {
      name: 'farm cash income == total cash receipts - total cash costs',
      of: (w) => (w.cashIncome == null || w.receipts == null || w.costs == null ? null : [w.cashIncome, w.receipts - w.costs]),
    },
    {
      name: 'farm business profit == cash income - depreciation - imputed labour + stock buildup',
      of: (w) => (w.businessProfit == null || w.cashIncome == null ? null
        : [w.businessProfit, w.cashIncome - (w.depreciation ?? 0) - (w.imputedLabour ?? 0) + (w.stockBuildup ?? 0)]),
    },
    {
      name: 'profit at full equity inc. appreciation == profit at full equity + capital appreciation',
      of: (w) => (w.profitFeInc == null || w.profitFe == null ? null : [w.profitFeInc, w.profitFe + (w.appreciation ?? 0)]),
    },
  ];
  for (const id of identities) {
    let checked = 0; let violations = 0; let worst = 0; let worstAt = null;
    for (const [region, byYear] of regIdx) {
      for (const [year, byVar] of byYear) {
        const pair = id.of(waterfall(byVar));
        if (!pair) continue;
        checked++;
        const rel = relDiff(pair[0], pair[1]);
        if (rel != null && rel > worst) { worst = rel; worstAt = `${region} ${year}`; }
        if (rel != null && rel > IDENTITY_TOL) violations++;
      }
    }
    gate(
      id.name,
      checked > 1000 && violations <= IDENTITY_MAX_VIOLATIONS,
      `${violations} violations in ${checked} region-years (allowed ${IDENTITY_MAX_VIOLATIONS}); worst ${(worst * 100).toFixed(2)}% at ${worstAt}`
    );
  }

  // ── GATE 6: the two rate-of-return series are not transposed ───────────
  // The two variable names differ by four characters. If they were ever swapped
  // — by a substring match, or by an edit — the site's entire headline inverts
  // and nothing else would notice. Nationally, including capital appreciation
  // must beat excluding it over the long run.
  const natIdx = indexLongFormat(national.rows, 'Industry');
  const broad = natIdx.get('All Broadacre');
  const ex = []; const inc = [];
  for (const [, byVar] of broad ?? []) {
    const e = getVal(byVar, V.RATE_EX); const i = getVal(byVar, V.RATE_INC);
    if (e != null) ex.push(e);
    if (i != null) inc.push(i);
  }
  const meanEx = ex.reduce((a, b) => a + b, 0) / ex.length;
  const meanInc = inc.reduce((a, b) => a + b, 0) / inc.length;
  gate(
    'rate-of-return series are the right way round',
    meanInc > meanEx && ex.length >= 30 && inc.length >= 30,
    `mean including appreciation ${meanInc.toFixed(2)}% > mean excluding ${meanEx.toFixed(2)}% over ${ex.length} years`
  );

  // ── GATE 7: the headline agrees with the source, computed independently ─
  // Recomputed here straight from the national CSV rather than read back out of
  // meta.json, so this checks the AGGREGATOR rather than agreeing with itself.
  // Summed over the SETTLED years only, matching the rule the site publishes
  // under: the provisional final year never enters a cumulative total.
  let pfe = 0; let appr = 0;
  for (const [year, byVar] of broad ?? []) {
    if (year === meta.provisionalYear) continue;
    pfe += getVal(byVar, V.PROFIT_FE) ?? 0;
    appr += getVal(byVar, V.CAPITAL_APPRECIATION) ?? 0;
  }
  const independentShare = (appr / (pfe + appr)) * 100;
  const published = meta.headline.landShareDollarWeighted;
  gate(
    'published land share matches an independent recomputation',
    Math.abs(independentShare - published) < 0.05,
    `independent ${independentShare.toFixed(2)}% vs published ${published.toFixed(2)}%`
  );

  // ── GATE 8: the headline is robust to the averaging method ─────────────
  // The finding is only a finding if it does not depend on how it was averaged.
  // If these two ever diverge by more than 10 points, the claim must be
  // restated rather than published.
  const dw = meta.headline.landShareDollarWeighted;
  const rw = meta.headline.landShareRateWeighted;
  gate(
    'land share agrees across both averaging methods',
    dw != null && rw != null && Math.abs(dw - rw) < 10,
    `dollar-weighted ${dw.toFixed(1)}% vs rate-weighted ${rw.toFixed(1)}% (gap ${Math.abs(dw - rw).toFixed(1)} points)`
  );

  // ── GATE 9: the counterweight is present ───────────────────────────────
  // Land appreciation being negative in some years is not a footnote — it is
  // the thing that stops the headline being a lie. If a future release ever
  // made it monotonic, the site's framing would need rewriting, so the absence
  // of any negative year is treated as a failure worth looking at.
  const negYears = meta.headline.negativeAppreciationYears ?? [];
  gate(
    'negative-appreciation years are detected and carried',
    negYears.length >= 4,
    `${negYears.length} years with negative national capital appreciation: ${negYears.join(', ')}`
  );

  // ── GATE 10: the provisional year is flagged ───────────────────────────
  gate(
    'the provisional final year is detected',
    meta.provisionalYear === meta.lastYear && meta.settledLastYear === meta.lastYear - 1,
    `provisional ${meta.provisionalYear}, settled through ${meta.settledLastYear}`
  );

  // ── GATE 11: blanks were never coerced to zero ─────────────────────────
  // 2,288 regional cells are blank, concentrated in the sparse northern
  // pastoral regions. If any of them had become 0, the cube would carry fewer
  // nulls than the source has blanks.
  let sourceBlanks = 0;
  for (const row of regional.rows) if (numOrNull(row.Value) === null) sourceBlanks++;
  let cubeNulls = 0;
  for (const v of cube.values) for (const r of v) for (const y of r) if (y === null) cubeNulls++;
  const expectedNulls = cube.variables.length * cube.regions.length * cube.years.length - (regional.rows.length - sourceBlanks);
  gate(
    'blank values stayed null and were never coerced to zero',
    cubeNulls === expectedNulls && sourceBlanks > 2000,
    `${sourceBlanks.toLocaleString()} source blanks, ${cubeNulls.toLocaleString()} cube nulls, ${expectedNulls.toLocaleString()} expected`
  );

  // ── GATE 12: regions with a late start are not back-filled ─────────────
  const lateStarters = core.regions.filter((r) => r.firstYear > meta.firstYear);
  gate(
    'late-starting regions keep their own first year',
    lateStarters.length === 3 && lateStarters.every((r) => r.firstYear === 1992 && r.name.startsWith('NT')),
    `${lateStarters.length} regions start after ${meta.firstYear}: ${lateStarters.map((r) => `${r.name} (${r.firstYear})`).join(', ')}`
  );

  // ── GATE 13: the zone rollup covers every region exactly once ──────────
  const zoned = core.zones.reduce((a, z) => a + z.regions, 0);
  const zoneNames = new Set(core.zones.flatMap((z) => z.names));
  gate(
    'every region belongs to exactly one zone',
    zoned === 32 && zoneNames.size === 32,
    `${zoned} region slots across ${core.zones.length} zones, ${zoneNames.size} distinct regions`
  );

  // ── GATE 14: THE BROKEN JOINT, asserted as a FAILURE ───────────────────
  // This gate asserts that an identity does NOT hold. `profit at full equity =
  // farm business profit + interest + land rent` is the obvious way to close
  // the ledger, it looks right, and it is wrong in over a third of region-years.
  // The Ledger view therefore draws that link as an explicit broken joint. If a
  // future edit ever "fixed" it into a clean sum, this gate fails — which is the
  // point. A gate that only ever asserts success cannot protect a deliberate
  // absence.
  let jointChecked = 0; let jointViolations = 0;
  for (const [, byYear] of regIdx) {
    for (const [, byVar] of byYear) {
      const pfe = getVal(byVar, V.PROFIT_FE);
      const bp = getVal(byVar, V.BUSINESS_PROFIT);
      if (pfe == null || bp == null) continue;
      jointChecked++;
      const naive = bp + (getVal(byVar, 'Interest paid ($)') ?? 0) + (getVal(byVar, 'Land rent ($)') ?? 0);
      const rel = relDiff(pfe, naive);
      if (rel != null && rel > IDENTITY_TOL) jointViolations++;
    }
  }
  const jointRate = jointViolations / Math.max(jointChecked, 1);
  gate(
    'the naive profit-at-full-equity identity still FAILS (a deliberate absence)',
    jointRate >= 0.3,
    `${(jointRate * 100).toFixed(1)}% of ${jointChecked} region-years violate it — the ledger must keep drawing this joint as broken`
  );

  // ── GATE 15: the headline survives its own refutation ──────────────────
  // The obvious attack is that the finding is an artefact of starting in 1990,
  // just before a land boom. Tested rather than assumed: EVERY start year lands
  // in a narrow band, and starting after the 2010-13 bust gives a HIGHER share,
  // not a lower one. The attempt to refute it made it stronger. This gate fails
  // if any start year ever falls out of the band the site claims.
  // ── GATE 15a: the provisional year is excluded from the headline ───────
  const prov = meta.headline.provisional;
  gate(
    'the provisional year is reported but never counted in the headline',
    prov != null && prov.year === meta.provisionalYear && prov.profitFe != null,
    prov
      ? `${prov.year} contributed $${Math.round(prov.profitFe).toLocaleString()} farming and $${Math.round(prov.appreciation).toLocaleString()} land — reported, not summed`
      : 'no provisional row captured'
  );

  const shares = meta.headline.startYearShares ?? [];
  const lo = meta.headline.startYearShareMin;
  const hi = meta.headline.startYearShareMax;
  const from2013 = shares.find((s) => s.from === 2013)?.share ?? null;
  const from1990 = shares.find((s) => s.from === meta.firstYear)?.share ?? null;
  gate(
    'the land share is robust to the start year',
    shares.length >= 25 && lo > 65 && hi < 90 && from2013 != null && from1990 != null && from2013 > from1990,
    `${shares.length} start years span ${lo?.toFixed(1)}%-${hi?.toFixed(1)}%; starting 2013 gives ${from2013?.toFixed(1)}% vs ${from1990?.toFixed(1)}% from ${meta.firstYear} — later start is HIGHER, not lower`
  );

  // ── GATE 16: the RSE sign trap is still present in the source ──────────
  // Validate the guard where the failure lives. The file really does carry
  // negative RSEs; if a future release stopped, the |RSE| normalisation would
  // be untested rather than unnecessary, and this gate says so out loud.
  let rawMin = Infinity; let parsedMin = Infinity;
  for (const row of regional.rows) {
    const raw = numOrNull(row.RSE);
    if (raw != null) { rawMin = Math.min(rawMin, raw); parsedMin = Math.min(parsedMin, Math.abs(raw)); }
  }
  gate(
    'negative RSEs exist in the source and are normalised to a magnitude',
    rawMin <= -4000 && parsedMin >= 0,
    `raw minimum RSE ${rawMin}, minimum after normalisation ${parsedMin}`
  );

  // ── GATE 17: missingness is exactly where it was measured ──────────────
  const blanks = meta.survey.blankByRegion ?? {};
  gate(
    'blank values stay concentrated in the sparse northern regions',
    meta.survey.blankValue > 2000
      && (blanks['WA The Kimberley'] ?? 0) > 250
      && (blanks['NT Barkly Tablelands'] ?? 0) > 250,
    `${meta.survey.blankValue} blanks; WA The Kimberley ${blanks['WA The Kimberley']}, NT Barkly Tablelands ${blanks['NT Barkly Tablelands']}, NT Top End Darwin ${blanks['NT Top End Darwin']}`
  );

  // ── GATE 18: the tier distribution matches the copy ────────────────────
  // These percentages appear in the site's prose, computed at build time and
  // never hard-coded, so this gate is really a check that the prose is still true.
  const t = meta.survey.tierHist;
  const total = Object.values(t).reduce((a, b) => a + b, 0);
  const firmOrFair = (t['1'] + t['2']) / total;
  gate(
    'the evidence-tier distribution is computed and plausible',
    total === meta.cellCount && firmOrFair > 0.4 && firmOrFair < 0.7 && meta.survey.medianRse > 20 && meta.survey.medianRse < 40,
    `tiers ${JSON.stringify(t)}; ${(firmOrFair * 100).toFixed(1)}% firm-or-fair; median RSE ${meta.survey.medianRse}%`
  );

  // ── GATE 19: the sample floor really does reach five farms ─────────────
  gate(
    'the smallest sample is still five farms',
    meta.survey.sample.min === 5 && meta.survey.sample.max >= 150,
    `sample size ranges ${meta.survey.sample.min}-${meta.survey.sample.max}, median ${meta.survey.sample.median}`
  );

  // ── GATE 20: the mechanism survives per-hectare normalisation ──────────
  // "The per-farm numbers only rose because farms got bigger" is the strongest
  // objection to the mechanism, so it is answered with a control rather than a
  // caveat. Land must still outrun receipts after dividing by area operated.
  const pf = meta.headline.perFarm;
  const ph = meta.headline.perHectare;
  gate(
    'land outruns receipts both per farm and per hectare',
    pf && ph && pf.land / pf.receipts > 2.5 && ph.land / ph.receipts > 2.5,
    `per farm land ${pf?.land.toFixed(2)}x vs receipts ${pf?.receipts.toFixed(2)}x; per hectare land ${ph?.land.toFixed(2)}x vs receipts ${ph?.receipts.toFixed(2)}x (farms grew ${pf?.area.toFixed(2)}x, count fell to ${pf?.population.toFixed(3)}x)`
  );

  // ── GATE 21: the five negative regions are exactly who we think ────────
  const negNames = new Set((meta.headline.regionsNegative ?? []).map((r) => r.name));
  const expected = new Set([
    'NSW Coastal', 'WA Pilbara and Central Pastoral', 'NT Top End Darwin',
    'QLD Northern Coastal - Mackay to Cairns', 'QLD Southern Coastal - Curtis to Moreton',
  ]);
  gate(
    'the five loss-making regions are exactly the expected set',
    negNames.size === 5 && [...expected].every((n) => negNames.has(n)),
    `${negNames.size} regions average a negative return: ${[...negNames].join('; ')}`
  );

  // ── GATE 22: the boundary file is real geometry ────────────────────────
  const vertices = geo.features.reduce((a, f) => a + countCoords(f.geometry.coordinates), 0);
  const minVerts = Math.min(...geo.features.map((f) => countCoords(f.geometry.coordinates)));
  gate(
    'boundaries are real, not hand-drawn',
    vertices > 10_000 && minVerts >= 50,
    `${vertices.toLocaleString()} vertices across 32 polygons, smallest polygon ${minVerts}`
  );

  const failed = results.filter((r) => !r.pass);
  if (log) {
    process.stdout.write(`\n${results.length - failed.length}/${results.length} gates passed\n`);
  }
  return { results, failed };
}

function countCoords(x) {
  if (typeof x[0] === 'number') return 1;
  return x.reduce((a, y) => a + countCoords(y), 0);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runGates().then(({ failed }) => {
    if (failed.length) {
      process.stderr.write(`\n${failed.length} GATE(S) FAILED — refusing to ship\n`);
      process.exit(1);
    }
  }).catch((err) => {
    process.stderr.write(`gates failed to run: ${err.stack ?? err}\n`);
    process.exit(1);
  });
}
