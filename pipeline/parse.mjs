// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Pure parsing and derivation for the ABARES farm survey files.
//
// This module has NO dependencies and reads nothing from disk, because the test
// suite imports it directly. A pipeline whose logic can only be exercised by
// running the whole download is a pipeline with no tests.

/** The variable names, pinned EXACTLY as ABARES spells them.
 *
 * The two rate-of-return names differ by four characters ("ex." vs "inc."). A
 * substring match on "Rate of return" picks whichever comes first and inverts
 * the entire finding this site is built on, silently and with no error. Both
 * are therefore constants, and a gate asserts the inc. series exceeds the ex.
 * series nationally over the long run.
 */
export const V = {
  RATE_EX: 'Rate of return ex. capital appreciation (%)',
  RATE_INC: 'Rate of return inc. capital appreciation (%)',
  RECEIPTS: 'Total cash receipts ($)',
  COSTS: 'Total cash costs ($)',
  CASH_INCOME: 'Farm cash income ($)',
  DEPRECIATION: 'Depreciation ($)',
  IMPUTED_LABOUR: 'Imputed labor cost ($)',
  STOCK_BUILDUP: 'Buildup in trading stocks ($)',
  BUSINESS_PROFIT: 'Farm business profit ($)',
  INTEREST: 'Interest paid ($)',
  PROFIT_FE: 'Profit at full equity ($)',
  CAPITAL_APPRECIATION: 'Capital appreciation ($)',
  PROFIT_FE_INC: 'Profit at full equity including capital appreciation ($)',
  LAND_VALUE: 'Value of land and fixed improvements ($)',
  DEBT: 'Farm business debt at 30 June ($)',
  EQUITY_RATIO: 'Equity ratio at 30 June (%)',
  CAPITAL_OPEN: 'Capital at 1 July ($)',
  CAPITAL_CLOSE: 'Total closing capital ($)',
  POPULATION: 'Population',
  SAMPLE: 'Sample Contributing',
  AREA: 'Area operated at 30 June (ha)',
  AREA_CROPPED: 'Total area cropped (ha)',
  AGE_OWNER: 'Age of owner manager (yrs)',
  OFF_FARM_WAGES: 'Total off farm wages ($)',
  NON_FARM_INCOME: 'Total non farm income ($)',
  HOURS_OWNER: 'Hours worked on farm by owner manager (hrsperwk)',
  OFF_FARM_HOURS_OWNER: 'Off-farm work for owner manager (hrsperwk)',
  BEEF_HERD: 'Beef herd at 30 June (no.)',
  SHEEP_FLOCK: 'Sheep flock at 30 June (no.)',
};

/** Receipt lines that make up the enterprise mix, in a stable display order. */
export const ENTERPRISE_LINES = [
  { key: 'wheat', variable: 'Wheat receipts ($)', label: 'Wheat', group: 'crop' },
  { key: 'barley', variable: 'Barley receipts ($)', label: 'Barley', group: 'crop' },
  { key: 'canola', variable: 'Canola receipts ($)', label: 'Canola', group: 'crop' },
  { key: 'oats', variable: 'Oats receipts ($)', label: 'Oats', group: 'crop' },
  { key: 'sorghum', variable: 'Sorghum receipts ($)', label: 'Sorghum', group: 'crop' },
  { key: 'lupins', variable: 'Lupins receipts ($)', label: 'Lupins', group: 'crop' },
  { key: 'grainLegumes', variable: 'Grain legumes receipts ($)', label: 'Grain legumes', group: 'crop' },
  { key: 'oilseeds', variable: 'Oilseeds receipts ($)', label: 'Other oilseeds', group: 'crop' },
  { key: 'cotton', variable: 'Cotton receipts ($)', label: 'Cotton', group: 'crop' },
  { key: 'beef', variable: 'Beef cattle receipts ($)', label: 'Beef cattle', group: 'livestock' },
  { key: 'sheep', variable: 'Sheep receipts ($)', label: 'Sheep', group: 'livestock' },
  { key: 'wool', variable: 'Wool receipts ($)', label: 'Wool', group: 'livestock' },
  { key: 'otherLivestock', variable: 'Other livestock receipts ($)', label: 'Other livestock', group: 'livestock' },
];

/** The individual cost lines, for the cost-structure view. */
export const COST_LINES = [
  { key: 'fertiliser', variable: 'Fertiliser ($)', label: 'Fertiliser', group: 'Crop inputs' },
  { key: 'chemicals', variable: 'Crop and pasture chemicals ($)', label: 'Crop & pasture chemicals', group: 'Crop inputs' },
  { key: 'seed', variable: 'Seed ($)', label: 'Seed', group: 'Crop inputs' },
  { key: 'contractsCropping', variable: 'Contracts - cropping ($)', label: 'Cropping contracts', group: 'Crop inputs' },
  { key: 'fodder', variable: 'Fodder ($)', label: 'Fodder', group: 'Livestock inputs' },
  { key: 'agistment', variable: 'Agistment ($)', label: 'Agistment', group: 'Livestock inputs' },
  { key: 'livestockMaterials', variable: 'Livestock materials ($)', label: 'Livestock materials', group: 'Livestock inputs' },
  { key: 'vet', variable: 'Vet fees ($)', label: 'Vet fees', group: 'Livestock inputs' },
  { key: 'shearing', variable: 'Shearing crutching ($)', label: 'Shearing & crutching', group: 'Livestock inputs' },
  { key: 'aiStud', variable: 'AI stud fees and herd testing ($)', label: 'AI, stud fees & herd testing', group: 'Livestock inputs' },
  { key: 'contractsLivestock', variable: 'Contracts - livestock ($)', label: 'Livestock contracts', group: 'Livestock inputs' },
  { key: 'wages', variable: 'Wages for hired labor ($)', label: 'Hired labour wages', group: 'Labour' },
  { key: 'interest', variable: 'Interest paid ($)', label: 'Interest', group: 'Finance & land' },
  { key: 'landRent', variable: 'Land rent ($)', label: 'Land rent', group: 'Finance & land' },
  { key: 'leasing', variable: 'Leasing charges ($)', label: 'Leasing charges', group: 'Finance & land' },
  { key: 'rates', variable: 'Shire and PPB rates ($)', label: 'Shire & PPB rates', group: 'Finance & land' },
  { key: 'fuel', variable: 'Fuel oil and grease ($)', label: 'Fuel, oil & grease', group: 'Overheads' },
  { key: 'repairs', variable: 'Repairs and maintenance ($)', label: 'Repairs & maintenance', group: 'Overheads' },
  { key: 'electricity', variable: 'Electricity ($)', label: 'Electricity', group: 'Overheads' },
  { key: 'insurance', variable: 'Insurance ($)', label: 'Insurance', group: 'Overheads' },
  { key: 'freight', variable: 'Total freight ($)', label: 'Freight', group: 'Overheads' },
  { key: 'handling', variable: 'Handling and marketing ($)', label: 'Handling & marketing', group: 'Overheads' },
  { key: 'water', variable: 'Water charges ($)', label: 'Water charges', group: 'Overheads' },
  { key: 'telephone', variable: 'Telephone ($)', label: 'Telephone', group: 'Overheads' },
  { key: 'stores', variable: 'Stores and rations ($)', label: 'Stores & rations', group: 'Overheads' },
  { key: 'accounting', variable: 'Accounting services ($)', label: 'Accounting', group: 'Services' },
  { key: 'advisory', variable: 'Advisory services ($)', label: 'Advisory services', group: 'Services' },
  { key: 'otherServices', variable: 'Other services ($)', label: 'Other services', group: 'Services' },
  { key: 'otherMaterials', variable: 'Other materials ($)', label: 'Other materials', group: 'Services' },
  { key: 'otherAdmin', variable: 'Other administration expenses ($)', label: 'Other administration', group: 'Services' },
];

/**
 * Split one CSV line, honouring double quotes.
 *
 * The ABARES files are not quoted today, but several region names contain
 * commas in other ABARES products ("NSW Tablelands (Northern Central and
 * Southern)" is one comma away from being one), and a naive `split(',')` fails
 * silently by shifting every later column — which is exactly how a named
 * person's memberships once got published as a regulatory restriction on
 * another site in this fleet. Cheap insurance.
 */
export function splitCsvLine(line) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (quoted) {
      if (c === '"') {
        if (line[i + 1] === '"') { cur += '"'; i++; }
        else quoted = false;
      } else cur += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { out.push(cur); cur = ''; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

export function parseCsv(text) {
  const lines = text.replace(/^﻿/, '').split(/\r?\n/).filter((l) => l.length > 0);
  if (!lines.length) return { header: [], rows: [] };
  const header = splitCsvLine(lines[0]).map((h) => h.trim());
  const rows = [];
  for (let i = 1; i < lines.length; i++) {
    const cells = splitCsvLine(lines[i]);
    const rec = {};
    for (let c = 0; c < header.length; c++) rec[header[c]] = (cells[c] ?? '').trim();
    rows.push(rec);
  }
  return { header, rows };
}

/**
 * A numeric cell, or null.
 *
 * Blank is the only sentinel in these files — there is no "na" token — but
 * blanks are real and concentrated: 2,288 of them, mostly in the sparse
 * northern pastoral regions where a variable was not collected. They are NOT
 * zero and must never be coerced to zero, or WA The Kimberley acquires 342
 * fabricated zeroes and drags every average it appears in.
 */
export function numOrNull(s) {
  if (s == null) return null;
  const t = String(s).trim();
  if (t === '') return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/**
 * Relative standard error, normalised.
 *
 * Two things about the RSE column that will bite anyone who assumes:
 *   1. it can be NEGATIVE (down to -4,266 in the regional file) wherever the
 *      underlying estimate is negative — the sign belongs to the estimate, not
 *      to the error, so reliability is always judged on the magnitude;
 *   2. it can be absent, for 32,391 of 150,498 regional cells.
 * An unknown RSE is returned as null and is treated as UNKNOWN downstream, not
 * as reliable. Defaulting a missing error to zero would silently promote every
 * unmeasured cell to the highest confidence band.
 */
export function normaliseRse(s) {
  const n = numOrNull(s);
  return n == null ? null : Math.abs(n);
}

/**
 * The evidence tier — the site's single uncertainty policy, computed once here
 * and applied identically by every view. There is no way to switch it off.
 *
 * TIER IS THE WORSE OF TWO LADDERS, because the two failure modes are
 * independent: a big sample can still produce a noisy estimate of a volatile
 * quantity, and a flattering RSE computed from five farms is not evidence of
 * anything — it is an error estimated from the same five farms.
 *
 *   RSE ladder     |RSE| <= 25 -> 1;  <= 50 -> 2;  <= 100 -> 3;  else/blank -> 4
 *   sample ladder  n >= 30 -> 1;  n >= 15 -> 2;  n >= 5 -> 3;  missing -> 4
 *   tier = max(rseTier, sampleTier), and a BLANK VALUE overrides everything -> 5
 *
 * ABARES' own guidance is the source of the 25/50 thresholds: use above 25%
 * with caution, treat above 50% as unreliable.
 *
 * What each tier means to a reader, and what the site is allowed to do with it:
 *   1 FIRM       read the number. Eligible for every ranking, mean and total.
 *   2 FAIR       read the number, allow a margin. Still eligible, marked.
 *   3 WEAK       read the direction, not the number. EXCLUDED from every
 *                ranking, mean, cumulative total and superlative.
 *   4 NO BASIS   we cannot say. Position is shown, magnitude is never encoded.
 *   5 NO ESTIMATE ABARES published none. Lines BREAK; nothing is interpolated.
 */
export const RSE_BANDS = { GOOD: 25, CAUTION: 50, POOR: 100 };
export const SAMPLE_BANDS = { GOOD: 30, FAIR: 15, POOR: 5 };
export const MIN_SAMPLE = SAMPLE_BANDS.FAIR;

export const TIER_LABEL = {
  1: 'firm', 2: 'fair', 3: 'weak', 4: 'no basis', 5: 'no estimate',
};

/** Tiers that may enter a ranking, a mean, a total or a superlative. */
export const RANKABLE_TIER = 2;

export function rseTier(rse) {
  if (rse == null) return 4;
  if (rse <= RSE_BANDS.GOOD) return 1;
  if (rse <= RSE_BANDS.CAUTION) return 2;
  if (rse <= RSE_BANDS.POOR) return 3;
  return 4;
}

export function sampleTier(sample) {
  if (sample == null) return 4;
  if (sample >= SAMPLE_BANDS.GOOD) return 1;
  if (sample >= SAMPLE_BANDS.FAIR) return 2;
  if (sample >= SAMPLE_BANDS.POOR) return 3;
  return 4;
}

export function tierOf(value, rse, sample) {
  if (value == null) return 5;
  return Math.max(rseTier(rse), sampleTier(sample));
}

/**
 * Is a difference between two estimates bigger than the noise on it?
 *
 * Half this site is differences — region minus median, this cost line minus the
 * peer group's, year on year. Drawing a difference of $400 between two
 * estimates each carrying $9,000 of standard error, in a colour that means
 * "higher", is the most common way a survey-based chart lies. Where this
 * returns false the mark is drawn in neutral grey and says so.
 *
 * Note this deliberately combines standard errors, not RSEs: se = |RSE|/100 x
 * |value|, added in quadrature. It is a rough screen, not a hypothesis test,
 * and the site never calls it a confidence interval.
 */
export function differenceIsMeaningful(v1, rse1, v2, rse2) {
  if (v1 == null || v2 == null) return false;
  if (rse1 == null || rse2 == null) return false;
  const se1 = (Math.abs(rse1) / 100) * Math.abs(v1);
  const se2 = (Math.abs(rse2) / 100) * Math.abs(v2);
  return Math.abs(v1 - v2) >= Math.sqrt(se1 * se1 + se2 * se2);
}

/** Index a long-format file into { [group]: { [year]: { [variable]: {v, rse} } } }. */
export function indexLongFormat(rows, groupKey) {
  const out = new Map();
  for (const r of rows) {
    const group = groupKey ? r[groupKey] : '__all__';
    const year = Number(r.Year);
    if (!Number.isFinite(year)) continue;
    let byYear = out.get(group);
    if (!byYear) { byYear = new Map(); out.set(group, byYear); }
    let byVar = byYear.get(year);
    if (!byVar) { byVar = new Map(); byYear.set(year, byVar); }
    byVar.set(r.Variable, { v: numOrNull(r.Value), rse: normaliseRse(r.RSE) });
  }
  return out;
}

export const getVal = (byVar, name) => byVar?.get(name)?.v ?? null;
export const getRse = (byVar, name) => byVar?.get(name)?.rse ?? null;

/**
 * The profit waterfall for one region-year, as ABARES actually defines it.
 *
 * Only the three identities below reproduce the published series (each holds in
 * 1,145 of 1,146 region-years, the exception being rounding):
 *
 *   farm cash income      = total cash receipts - total cash costs
 *   farm business profit  = farm cash income - depreciation - imputed labour
 *                           + buildup in trading stocks
 *   profit at full equity
 *     including appreciation = profit at full equity + capital appreciation
 *
 * Two plausible-looking identities do NOT hold and are deliberately absent:
 * `profit at full equity = business profit + interest + rent` is violated in
 * 37.5% of region-years, and `rate of return = profit / capital` in 20-56%
 * depending on which capital denominator you choose. That is why the rate
 * series is read straight from the file and never recomputed here — deriving it
 * would put numbers on the site that disagree with ABARES' own publication
 * while looking perfectly reasonable.
 */
export function waterfall(byVar) {
  const receipts = getVal(byVar, V.RECEIPTS);
  const costs = getVal(byVar, V.COSTS);
  const cashIncome = getVal(byVar, V.CASH_INCOME);
  const depreciation = getVal(byVar, V.DEPRECIATION);
  const imputedLabour = getVal(byVar, V.IMPUTED_LABOUR);
  const stockBuildup = getVal(byVar, V.STOCK_BUILDUP);
  const businessProfit = getVal(byVar, V.BUSINESS_PROFIT);
  const profitFe = getVal(byVar, V.PROFIT_FE);
  const appreciation = getVal(byVar, V.CAPITAL_APPRECIATION);
  const profitFeInc = getVal(byVar, V.PROFIT_FE_INC);
  return { receipts, costs, cashIncome, depreciation, imputedLabour, stockBuildup, businessProfit, profitFe, appreciation, profitFeInc };
}

/** Relative difference, used by every identity check. */
export function relDiff(a, b) {
  if (a == null || b == null) return null;
  const denom = Math.max(Math.abs(a), Math.abs(b), 1);
  return Math.abs(a - b) / denom;
}

/**
 * The land share of the total return, dollar-weighted over a set of years.
 *
 * Deliberately dollar-weighted rather than a mean of annual percentages. The
 * two methods agree here (75.1% against 70.4% nationally), which is the point:
 * a finding that moved depending on the averaging choice would not be a finding.
 * Both are computed and both are published so the reader can see they agree.
 *
 * Returns null when the denominator is non-positive — over a window where the
 * two components sum to zero or less, "share of the total" is not a meaningful
 * quantity and printing one would be worse than printing nothing.
 */
export function landShare(profitFeSum, appreciationSum) {
  if (profitFeSum == null || appreciationSum == null) return null;
  const total = profitFeSum + appreciationSum;
  if (!(total > 0)) return null;
  return (appreciationSum / total) * 100;
}
