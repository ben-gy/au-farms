// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Turn the cached ABARES CSVs into the JSON the site serves.
//
// Output shape, and why it is split this way:
//   meta.json      small, and always revalidated by the client. Everything else
//                  is versioned by the as-at date in its URL, because a
//                  content-hashed bundle served against last deploy's unhashed
//                  data files is how a returning visitor once ran new code over
//                  old numbers inside a CDN cache window.
//   core.json      everything the default views need, in one request.
//   cube.json      the full 132-variable regional cube, lazily loaded only when
//                  the Explorer view is opened. Columnar, because a row-per-cell
//                  JSON of 150,498 records is 10 MB of repeated key strings.
//   industry.json  national and state estimates by industry (the only place an
//                  industry split exists at all).
//   spread.json    the size and performance-third files.
//   regions.geojson written by collect.mjs via mapshaper.

import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  V, ENTERPRISE_LINES, COST_LINES, parseCsv, indexLongFormat, getVal, getRse,
  numOrNull, normaliseRse, tierOf, waterfall, landShare, SAMPLE_BANDS, RSE_BANDS,
} from './parse.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = resolve(ROOT, 'pipeline/cache');
const OUT = resolve(ROOT, 'public/data');

const readCache = async (key) => parseCsv(await readFile(resolve(CACHE, `${key}.csv`), 'utf8'));

/** Two-letter state prefix off the region name — every one starts with it. */
function stateOf(regionName) {
  const m = /^(NSW|VIC|QLD|SA|WA|TAS|NT|ACT)\b/.exec(regionName);
  return m ? m[1] : null;
}

async function main() {
  await mkdir(OUT, { recursive: true });

  const regional = await readCache('regional');
  const national = await readCache('national');
  const state = await readCache('state');
  const size = await readCache('size');
  const performance = await readCache('performance');

  const geo = JSON.parse(await readFile(resolve(OUT, 'regions.geojson'), 'utf8'));

  // ── region metadata, driven by the shapefile ────────────────────────────
  // The shapefile is the authority on which regions exist and what zone each
  // sits in. The zone field is ABARES' own agro-climatic classification
  // (Pastoral / Wheat-Sheep / High Rainfall), not something invented here — it
  // turns out to explain most of the variation in what farming earns.
  const regions = geo.features.map((f) => ({
    name: f.properties.name,
    code: f.properties.aagis,
    zone: f.properties.zone,
    state: stateOf(f.properties.name),
  })).sort((a, b) => a.name.localeCompare(b.name));

  const regionNames = new Set(regions.map((r) => r.name));
  const csvRegions = new Set(regional.rows.map((r) => r['ABARES region']));

  // THE load-bearing join gate. A future ABARES rename would otherwise drop
  // regions off the map silently, with every chart still rendering happily.
  const missingInCsv = [...regionNames].filter((n) => !csvRegions.has(n));
  const missingInGeo = [...csvRegions].filter((n) => !regionNames.has(n));
  if (missingInCsv.length || missingInGeo.length) {
    throw new Error(
      `region join broken — ${missingInCsv.length} boundary regions absent from the CSV ` +
      `(${missingInCsv.join(', ')}), ${missingInGeo.length} CSV regions absent from the boundaries ` +
      `(${missingInGeo.join(', ')})`
    );
  }

  const regIdx = indexLongFormat(regional.rows, 'ABARES region');
  const natIdx = indexLongFormat(national.rows, 'Industry');
  const stateIdx = indexLongFormat(state.rows, 'State');

  const years = [...new Set(regional.rows.map((r) => Number(r.Year)))].filter(Number.isFinite).sort((a, b) => a - b);
  const firstYear = years[0];
  const lastYear = years[years.length - 1];

  // ── provisional-year detection, computed rather than hard-coded ─────────
  // ABARES' newest year is a provisional estimate. It gives itself away by
  // carrying forward the farm population almost exactly (49,241 -> 49,242
  // nationally) while the dollar series do move. Detecting it rather than
  // pinning it to 2025 means the flag survives next year's release.
  const natBroad = natIdx.get('All Broadacre');
  const popLast = getVal(natBroad?.get(lastYear), V.POPULATION);
  const popPrev = getVal(natBroad?.get(lastYear - 1), V.POPULATION);
  const provisionalYear =
    popLast != null && popPrev != null && Math.abs(popLast - popPrev) / Math.max(popPrev, 1) < 0.001
      ? lastYear
      : null;

  /** Years safe to use in a trend claim: everything except the provisional one. */
  const settledYears = years.filter((y) => y !== provisionalYear);
  const settledLast = settledYears[settledYears.length - 1];

  // ── the headline, computed two independent ways ────────────────────────
  // If the two methods disagreed, the finding would be an artefact of the
  // averaging choice rather than a fact about Australian farming. They agree,
  // so both are published and the site says so.
  const natSeries = [];
  for (const y of years) {
    const byVar = natBroad?.get(y);
    if (!byVar) continue;
    natSeries.push({
      year: y,
      ...waterfall(byVar),
      rateEx: getVal(byVar, V.RATE_EX),
      rateInc: getVal(byVar, V.RATE_INC),
      landValue: getVal(byVar, V.LAND_VALUE),
      debt: getVal(byVar, V.DEBT),
      equityRatio: getVal(byVar, V.EQUITY_RATIO),
      population: getVal(byVar, V.POPULATION),
      area: getVal(byVar, V.AREA),
      capitalOpen: getVal(byVar, V.CAPITAL_OPEN),
    });
  }

  const sum = (arr, k) => arr.reduce((a, r) => a + (r[k] ?? 0), 0);
  const mean = (arr) => (arr.length ? arr.reduce((a, b) => a + b, 0) / arr.length : null);

  // THE PROVISIONAL YEAR IS EXCLUDED FROM EVERY CUMULATIVE TOTAL AND MEAN.
  //
  // ABARES will revise it, and this site's own rule is that no trend, mean,
  // ranking or total may include it. Folding it into the headline would mean
  // the site's single most-quoted number changes next December for a reason
  // the reader was never told about. Its contribution is reported separately
  // instead, so nothing is hidden — it is just not counted.
  const settled = natSeries.filter((r) => r.year !== provisionalYear);
  const provisionalRow = natSeries.find((r) => r.year === provisionalYear) ?? null;

  const profitFeSum = sum(settled, 'profitFe');
  const apprSum = sum(settled, 'appreciation');
  const dollarWeighted = landShare(profitFeSum, apprSum);

  const rateExVals = settled.map((r) => r.rateEx).filter((v) => v != null);
  const rateIncVals = settled.map((r) => r.rateInc).filter((v) => v != null);
  const meanEx = mean(rateExVals);
  const meanInc = mean(rateIncVals);
  const rateWeighted = meanInc && meanInc !== 0 ? (1 - meanEx / meanInc) * 100 : null;

  // The counterweight is measured over ALL years, provisional included: a year
  // in which land value fell is a fact worth showing even while its magnitude
  // is still being revised, and excluding it could only ever flatter the story.
  const negativeApprYears = natSeries.filter((r) => (r.appreciation ?? 0) < 0).map((r) => r.year);

  // ── per-region summaries ───────────────────────────────────────────────
  const regionSummary = regions.map((meta) => {
    const byYear = regIdx.get(meta.name);
    const series = [];
    for (const y of years) {
      const byVar = byYear?.get(y);
      if (!byVar) continue;
      const sample = getVal(byVar, V.SAMPLE);
      const w = waterfall(byVar);
      series.push({
        year: y,
        rateEx: getVal(byVar, V.RATE_EX),
        rateInc: getVal(byVar, V.RATE_INC),
        rateExRse: getRse(byVar, V.RATE_EX),
        rateIncRse: getRse(byVar, V.RATE_INC),
        sample,
        // The tier of the rate-of-return estimate — the series this site leads
        // with, so it is the one whose evidence quality is carried alongside.
        tier: tierOf(getVal(byVar, V.RATE_EX), getRse(byVar, V.RATE_EX), sample),
        apprTier: tierOf(getVal(byVar, V.CAPITAL_APPRECIATION), getRse(byVar, V.CAPITAL_APPRECIATION), sample),
        receipts: w.receipts,
        costs: w.costs,
        cashIncome: w.cashIncome,
        businessProfit: w.businessProfit,
        profitFe: w.profitFe,
        appreciation: w.appreciation,
        profitFeInc: w.profitFeInc,
        landValue: getVal(byVar, V.LAND_VALUE),
        debt: getVal(byVar, V.DEBT),
        equityRatio: getVal(byVar, V.EQUITY_RATIO),
        population: getVal(byVar, V.POPULATION),
        area: getVal(byVar, V.AREA),
        areaCropped: getVal(byVar, V.AREA_CROPPED),
        ageOwner: getVal(byVar, V.AGE_OWNER),
        offFarmIncome: getVal(byVar, V.NON_FARM_INCOME),
      });
    }
    const ex = series.map((s) => s.rateEx).filter((v) => v != null);
    const inc = series.map((s) => s.rateInc).filter((v) => v != null);
    const pfeSum = sum(series, 'profitFe');
    const apSum = sum(series, 'appreciation');
    // Each region is rebased on its OWN first observed year — the three NT
    // regions start in 1992, and assuming 1990 would silently index them
    // against a year they do not have.
    const ownFirstYear = series.length ? series[0].year : null;
    return {
      ...meta,
      firstYear: ownFirstYear,
      meanRateEx: mean(ex),
      meanRateInc: mean(inc),
      landShare: landShare(pfeSum, apSum),
      medianSample: median(series.map((s) => s.sample).filter((v) => v != null)),
      minSample: series.length ? Math.min(...series.map((s) => s.sample ?? Infinity)) : null,
      weakYears: series.filter((s) => s.tier >= 3).length,
      worstYearTier: series.length ? Math.max(...series.map((s) => s.tier)) : 5,
      // A 36-year mean takes the MEDIAN tier of its contributing years, not the
      // worst. Taking the worst would mark 31 of 32 regions "no basis" — every
      // region has at least one bad year somewhere in 36 — which would suppress
      // the whole site and tell the reader nothing. Taking the best would be a
      // lie. The median says what most of the evidence behind this average
      // actually looks like, and `weakYears` and `minSample` sit beside it so a
      // reader can see the tail rather than take the summary on trust.
      tier: series.length ? Math.round(median(series.map((s) => s.tier))) : 5,
      series,
    };
  });

  // ── zone rollup ────────────────────────────────────────────────────────
  const zones = {};
  for (const r of regionSummary) {
    (zones[r.zone] ??= []).push(r);
  }
  const zoneSummary = Object.entries(zones).map(([zone, rs]) => {
    const ex = rs.map((r) => r.meanRateEx).filter((v) => v != null);
    const inc = rs.map((r) => r.meanRateInc).filter((v) => v != null);
    const me = mean(ex);
    const mi = mean(inc);
    return {
      zone,
      regions: rs.length,
      meanRateEx: me,
      meanRateInc: mi,
      // The appreciation CONTRIBUTION in points, which is the honest comparison
      // across zones: land appreciates at a broadly similar rate everywhere, so
      // the high-rainfall zone's ~98% land share is driven by its farm profit
      // being near zero, NOT by unusually large appreciation. Publishing only
      // the share would invite exactly the wrong reading.
      appreciationPoints: me != null && mi != null ? mi - me : null,
      landShare: me != null && mi != null && mi > 0 ? (1 - me / mi) * 100 : null,
      names: rs.map((r) => r.name).sort(),
    };
  }).sort((a, b) => (a.meanRateEx ?? 0) - (b.meanRateEx ?? 0));

  // ── enterprise mix and cost structure, per region per year ─────────────
  const mixByRegion = {};
  const costsByRegion = {};
  for (const meta of regions) {
    const byYear = regIdx.get(meta.name);
    const mix = [];
    const cost = [];
    for (const y of years) {
      const byVar = byYear?.get(y);
      if (!byVar) continue;
      const m = { year: y };
      for (const line of ENTERPRISE_LINES) m[line.key] = getVal(byVar, line.variable);
      mix.push(m);
      const c = { year: y, total: getVal(byVar, V.COSTS) };
      for (const line of COST_LINES) c[line.key] = getVal(byVar, line.variable);
      cost.push(c);
    }
    mixByRegion[meta.name] = mix;
    costsByRegion[meta.name] = cost;
  }

  // ── the full explorer cube, columnar ───────────────────────────────────
  const variables = [...new Set(regional.rows.map((r) => r.Variable))].sort();
  const regionOrder = regions.map((r) => r.name);
  const vIndex = new Map(variables.map((v, i) => [v, i]));
  const rIndex = new Map(regionOrder.map((r, i) => [r, i]));
  const yIndex = new Map(years.map((y, i) => [y, i]));
  const values = variables.map(() => regionOrder.map(() => years.map(() => null)));
  const rses = variables.map(() => regionOrder.map(() => years.map(() => null)));
  for (const row of regional.rows) {
    const vi = vIndex.get(row.Variable);
    const ri = rIndex.get(row['ABARES region']);
    const yi = yIndex.get(Number(row.Year));
    if (vi == null || ri == null || yi == null) continue;
    const v = numOrNull(row.Value);
    values[vi][ri][yi] = v == null ? null : round(v);
    const rse = normaliseRse(row.RSE);
    rses[vi][ri][yi] = rse == null ? null : Math.round(rse);
  }

  // ── industry splits (national + state) ─────────────────────────────────
  const industries = [...new Set(national.rows.map((r) => r.Industry))].sort();
  const industrySeries = {};
  for (const ind of industries) {
    const byYear = natIdx.get(ind);
    const rows = [];
    for (const y of years) {
      const byVar = byYear?.get(y);
      if (!byVar) continue;
      rows.push({
        year: y,
        rateEx: getVal(byVar, V.RATE_EX),
        rateInc: getVal(byVar, V.RATE_INC),
        cashIncome: getVal(byVar, V.CASH_INCOME),
        businessProfit: getVal(byVar, V.BUSINESS_PROFIT),
        profitFe: getVal(byVar, V.PROFIT_FE),
        appreciation: getVal(byVar, V.CAPITAL_APPRECIATION),
        receipts: getVal(byVar, V.RECEIPTS),
        costs: getVal(byVar, V.COSTS),
        landValue: getVal(byVar, V.LAND_VALUE),
        debt: getVal(byVar, V.DEBT),
        equityRatio: getVal(byVar, V.EQUITY_RATIO),
        population: getVal(byVar, V.POPULATION),
        area: getVal(byVar, V.AREA),
      });
    }
    industrySeries[ind] = rows;
  }

  const states = [...new Set(state.rows.map((r) => r.State))].filter(Boolean).sort();
  const stateSeries = {};
  for (const st of states) {
    const byYear = stateIdx.get(st);
    const rows = [];
    for (const y of years) {
      const byVar = byYear?.get(y);
      if (!byVar) continue;
      rows.push({ year: y, rateEx: getVal(byVar, V.RATE_EX), rateInc: getVal(byVar, V.RATE_INC) });
    }
    stateSeries[st] = rows;
  }

  // ── size and performance thirds ────────────────────────────────────────
  // These two files END EARLIER than the regional and national files (2023 and
  // 2022 against 2025). Their own last year is carried through to the UI so a
  // chart can say so, rather than trailing off and looking like a collapse.
  const sizeIdx = indexLongFormat(size.rows.filter((r) => r.Industry === 'All Broadacre'), 'Size');
  const perfIdx = indexLongFormat(performance.rows, 'Size');
  const sizeYears = [...new Set(size.rows.map((r) => Number(r.Year)))].filter(Number.isFinite).sort((a, b) => a - b);
  const perfYears = [...new Set(performance.rows.map((r) => Number(r.Year)))].filter(Number.isFinite).sort((a, b) => a - b);

  const buildBand = (idx, bands, yrs) => {
    const out = {};
    for (const band of bands) {
      const byYear = idx.get(band);
      const rows = [];
      for (const y of yrs) {
        const byVar = byYear?.get(y);
        if (!byVar) continue;
        rows.push({
          year: y,
          rateEx: getVal(byVar, V.RATE_EX),
          rateInc: getVal(byVar, V.RATE_INC),
          cashIncome: getVal(byVar, V.CASH_INCOME),
          businessProfit: getVal(byVar, V.BUSINESS_PROFIT),
          receipts: getVal(byVar, V.RECEIPTS),
          costs: getVal(byVar, V.COSTS),
          landValue: getVal(byVar, V.LAND_VALUE),
          debt: getVal(byVar, V.DEBT),
          equityRatio: getVal(byVar, V.EQUITY_RATIO),
          area: getVal(byVar, V.AREA),
          population: getVal(byVar, V.POPULATION),
        });
      }
      out[band] = rows;
    }
    return out;
  };

  const spread = {
    size: buildBand(sizeIdx, ['Small', 'Medium', 'Large'], sizeYears),
    performance: buildBand(perfIdx, ['Low', 'Middle', 'High'], perfYears),
    sizeLastYear: sizeYears[sizeYears.length - 1],
    performanceLastYear: perfYears[perfYears.length - 1],
  };

  // ── survey coverage, for the honesty view ──────────────────────────────
  let cells = 0; let blankValue = 0; let blankRse = 0;
  let rawMinRse = Infinity;
  const rseHist = { good: 0, caution: 0, unreliable: 0, unknown: 0 };
  const blankByRegion = {};
  // Sample size is per region-year, so it has to be looked up to tier a cell.
  const sampleAt = new Map();
  for (const [region, byYear] of regIdx) {
    for (const [year, byVar] of byYear) sampleAt.set(`${region}|${year}`, getVal(byVar, V.SAMPLE));
  }
  const tierHist = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  for (const row of regional.rows) {
    cells++;
    if (row.Value === '') { blankValue++; blankByRegion[row['ABARES region']] = (blankByRegion[row['ABARES region']] ?? 0) + 1; }
    if (row.RSE === '') blankRse++;
    const raw = numOrNull(row.RSE);
    if (raw != null && raw < rawMinRse) rawMinRse = raw;
    const rse = normaliseRse(row.RSE);
    if (rse == null) rseHist.unknown++;
    else if (rse <= RSE_BANDS.GOOD) rseHist.good++;
    else if (rse <= RSE_BANDS.CAUTION) rseHist.caution++;
    else rseHist.unreliable++;
    tierHist[tierOf(numOrNull(row.Value), rse, sampleAt.get(`${row['ABARES region']}|${Number(row.Year)}`))]++;
  }

  // ── the headline, stress-tested against its own start year ─────────────
  // The obvious attack on "three quarters of the return is land" is that it is
  // an artefact of starting in 1990, just before a land boom. It is not: every
  // start year from 1990 to 2020 lands between 74% and 82%, and starting in
  // 2013 — after the second land-price bust — gives a HIGHER share, not a
  // lower one. The attempt to refute the finding made it stronger, so the
  // sensitivity curve is published rather than described.
  const startYearShares = [];
  for (const from of years.filter((y) => y <= settledLast - 4)) {
    const window = natSeries.filter((r) => r.year >= from && r.year <= settledLast);
    const p = sum(window, 'profitFe');
    const c = sum(window, 'appreciation');
    const s = landShare(p, c);
    if (s != null) startYearShares.push({ from, share: s, profitFe: Math.round(p), appreciation: Math.round(c) });
  }
  const shareValues = startYearShares.map((s) => s.share);

  const allSamples = [];
  for (const [, v] of sampleAt) if (v != null) allSamples.push(v);

  const asAt = new Date().toISOString().slice(0, 10);

  const meta = {
    asAt,
    dataVersion: `${lastYear}`,
    firstYear,
    lastYear,
    provisionalYear,
    settledLastYear: settledLast,
    regionCount: regions.length,
    variableCount: variables.length,
    cellCount: cells,
    industries,
    states,
    survey: {
      blankValue,
      blankRse,
      blankByRegion,
      rseHist,
      tierHist,
      rseBands: RSE_BANDS,
      sampleBands: SAMPLE_BANDS,
      rawMinRse: Number.isFinite(rawMinRse) ? rawMinRse : null,
      medianRse: median(regional.rows.map((r) => normaliseRse(r.RSE)).filter((v) => v != null)),
      sample: {
        min: allSamples.length ? Math.min(...allSamples) : null,
        median: median(allSamples),
        max: allSamples.length ? Math.max(...allSamples) : null,
      },
      // The share of cells above each ABARES threshold, computed at build time.
      // These numbers appear in the site's copy and must never be hard-coded
      // there — a data refresh that moved them would leave the prose lying.
      pctOver25: (100 * (rseHist.caution + rseHist.unreliable)) / (cells - rseHist.unknown),
      pctOver50: (100 * rseHist.unreliable) / (cells - rseHist.unknown),
    },
    headline: {
      profitFeSum: Math.round(profitFeSum),
      appreciationSum: Math.round(apprSum),
      landShareDollarWeighted: dollarWeighted,
      landShareRateWeighted: rateWeighted,
      meanRateEx: meanEx,
      meanRateInc: meanInc,
      provisional: provisionalRow
        ? { year: provisionalRow.year, profitFe: provisionalRow.profitFe, appreciation: provisionalRow.appreciation }
        : null,
      negativeAppreciationYears: negativeApprYears,
      // Computed, never written into the prose by hand. An earlier draft of the
      // About copy asserted "269 region-years", which is the count of falls in
      // land VALUE — a different measure from capital appreciation going
      // negative (277). Two plausible numbers, one sentence, and no way to tell
      // them apart by eye: exactly the sort of thing that must be derived.
      negativeApprRegionYears: regionSummary.reduce(
        (a, r) => a + r.series.filter((s) => (s.appreciation ?? 0) < 0).length, 0),
      totalRegionYears: regionSummary.reduce((a, r) => a + r.series.length, 0),
      regionsUnderOnePercent: regionSummary.filter((r) => (r.meanRateEx ?? 0) < 1).length,
      regionsNegative: regionSummary.filter((r) => (r.meanRateEx ?? 0) < 0).map((r) => ({ name: r.name, meanRateEx: r.meanRateEx })),
      startYearShares,
      startYearShareMin: shareValues.length ? Math.min(...shareValues) : null,
      startYearShareMax: shareValues.length ? Math.max(...shareValues) : null,
      // The composition answer to "this is just consolidation": normalised per
      // hectare operated rather than per farm, land still outruns receipts.
      perFarm: mechanismRatios(natSeries, firstYear, settledLast, false),
      perHectare: mechanismRatios(natSeries, firstYear, settledLast, true),
    },
    spreadCoverage: { sizeLastYear: spread.sizeLastYear, performanceLastYear: spread.performanceLastYear },
  };

  const core = {
    asAt,
    years,
    settledYears,
    provisionalYear,
    regions: regionSummary,
    zones: zoneSummary,
    national: natSeries,
    mix: mixByRegion,
    costs: costsByRegion,
    enterpriseLines: ENTERPRISE_LINES,
    costLines: COST_LINES,
  };

  const cube = { regions: regionOrder, years, variables, values, rse: rses };
  const industry = { years, industries, industrySeries, states, stateSeries };

  await writeJson('meta.json', meta);
  await writeJson('core.json', core);
  await writeJson('cube.json', cube);
  await writeJson('industry.json', industry);
  await writeJson('spread.json', spread);

  process.stdout.write(`aggregate: ${regions.length} regions, ${variables.length} variables, ${years.length} years\n`);
  process.stdout.write(`  land share dollar-weighted ${dollarWeighted?.toFixed(1)}% / rate-weighted ${rateWeighted?.toFixed(1)}%\n`);
  process.stdout.write(`  provisional year: ${provisionalYear ?? 'none detected'}\n`);
  for (const f of ['meta.json', 'core.json', 'cube.json', 'industry.json', 'spread.json']) {
    process.stdout.write(`  ${f}: ${((await stat(resolve(OUT, f))).size / 1024).toFixed(0)} KB\n`);
  }
}

/**
 * The mechanism, as ratios between the first and last settled year.
 *
 * `perHectare` divides each per-farm figure by area operated, which is the
 * honest answer to "the per-farm numbers only rose because farms got bigger".
 * They did get bigger — 1.24x — and the divergence survives it anyway.
 */
function mechanismRatios(series, fromYear, toYear, perHa) {
  const a = series.find((r) => r.year === fromYear);
  const b = series.find((r) => r.year === toYear);
  if (!a || !b) return null;
  const norm = (row, key) => {
    const v = row[key];
    if (v == null) return null;
    if (!perHa) return v;
    return row.area ? v / row.area : null;
  };
  const ratio = (key) => {
    const x = norm(a, key); const y = norm(b, key);
    return x && y ? y / x : null;
  };
  return {
    fromYear, toYear,
    land: ratio('landValue'),
    debt: ratio('debt'),
    receipts: ratio('receipts'),
    area: perHa ? null : (a.area && b.area ? b.area / a.area : null),
    population: perHa ? null : (a.population && b.population ? b.population / a.population : null),
  };
}

function median(arr) {
  if (!arr.length) return null;
  const s = [...arr].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** Dollars to the nearest dollar, ratios to 3dp — keeps the cube compact. */
function round(v) {
  if (Math.abs(v) >= 1000) return Math.round(v);
  return Math.round(v * 1000) / 1000;
}

async function writeJson(name, data) {
  await writeFile(resolve(OUT, name), JSON.stringify(data));
}

main().catch((err) => {
  process.stderr.write(`aggregate failed: ${err.stack ?? err}\n`);
  process.exit(1);
});
