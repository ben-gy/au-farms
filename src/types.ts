// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>

/** ABARES' own agro-climatic classification, carried on the boundary file. */
export type Zone = 'Pastoral' | 'Wheat Sheep' | 'High Rainfall';

/**
 * The evidence tier a value falls in — the worse of the RSE ladder and the
 * sample-size ladder, computed once in pipeline/parse.mjs.
 *
 * 1 firm · 2 fair · 3 weak · 4 no basis · 5 no estimate.
 *
 * Tier 4 is not a synonym for "good but unmeasured": 32,391 regional cells
 * carry no RSE at all, and treating a missing error as a small one would
 * silently promote every unmeasured cell to full confidence.
 */
export type Tier = 1 | 2 | 3 | 4 | 5;

export interface RegionYear {
  year: number;
  rateEx: number | null;
  rateInc: number | null;
  rateExRse: number | null;
  rateIncRse: number | null;
  sample: number | null;
  /** Evidence tier of the rate-of-return estimate: 1 firm … 5 no estimate. */
  tier: Tier;
  /** Evidence tier of the capital-appreciation estimate, tiered separately. */
  apprTier: Tier;
  receipts: number | null;
  costs: number | null;
  cashIncome: number | null;
  businessProfit: number | null;
  profitFe: number | null;
  appreciation: number | null;
  profitFeInc: number | null;
  landValue: number | null;
  debt: number | null;
  equityRatio: number | null;
  population: number | null;
  area: number | null;
  areaCropped: number | null;
  ageOwner: number | null;
  offFarmIncome: number | null;
}

export interface Region {
  name: string;
  code: number;
  zone: Zone;
  state: string | null;
  /** The region's OWN first observed year — three NT regions start in 1992. */
  firstYear: number;
  meanRateEx: number | null;
  meanRateInc: number | null;
  landShare: number | null;
  medianSample: number | null;
  minSample: number | null;
  /** How many of this region's years carry weak evidence or worse (tier >= 3). */
  weakYears: number;
  /** The worst single year's tier — the tail behind the summary. */
  worstYearTier: Tier;
  /**
   * The MEDIAN tier of the contributing years, not the worst.
   *
   * Taking the worst would mark 31 of 32 regions "no basis" — every region has
   * one bad year somewhere in 36 — which would suppress the whole site and tell
   * the reader nothing. `weakYears` and `minSample` sit beside this so the tail
   * is visible rather than taken on trust.
   */
  tier: Tier;
  series: RegionYear[];
}

export interface ZoneSummary {
  zone: Zone;
  regions: number;
  meanRateEx: number | null;
  meanRateInc: number | null;
  /** Appreciation's contribution in percentage POINTS, not as a share. */
  appreciationPoints: number | null;
  landShare: number | null;
  names: string[];
}

export interface NationalYear {
  year: number;
  receipts: number | null;
  costs: number | null;
  cashIncome: number | null;
  depreciation: number | null;
  imputedLabour: number | null;
  stockBuildup: number | null;
  businessProfit: number | null;
  profitFe: number | null;
  appreciation: number | null;
  profitFeInc: number | null;
  rateEx: number | null;
  rateInc: number | null;
  landValue: number | null;
  debt: number | null;
  equityRatio: number | null;
  population: number | null;
  area: number | null;
  capitalOpen: number | null;
}

export interface Line { key: string; variable: string; label: string; group: string }

export interface MechanismRatios {
  fromYear: number;
  toYear: number;
  land: number | null;
  debt: number | null;
  receipts: number | null;
  /** Null in the per-hectare view — area is the denominator there. */
  area: number | null;
  population: number | null;
}

export interface Core {
  asAt: string;
  years: number[];
  settledYears: number[];
  provisionalYear: number | null;
  regions: Region[];
  zones: ZoneSummary[];
  national: NationalYear[];
  mix: Record<string, Array<Record<string, number | null>>>;
  costs: Record<string, Array<Record<string, number | null>>>;
  enterpriseLines: Line[];
  costLines: Line[];
}

export interface Meta {
  asAt: string;
  dataVersion: string;
  firstYear: number;
  lastYear: number;
  provisionalYear: number | null;
  settledLastYear: number;
  regionCount: number;
  variableCount: number;
  cellCount: number;
  industries: string[];
  states: string[];
  survey: {
    blankValue: number;
    blankRse: number;
    blankByRegion: Record<string, number>;
    rseHist: { good: number; caution: number; unreliable: number; unknown: number };
    tierHist: Record<string, number>;
    rseBands: { GOOD: number; CAUTION: number; POOR: number };
    sampleBands: { GOOD: number; FAIR: number; POOR: number };
    /** The most negative RAW RSE in the file — evidence the sign trap is real. */
    rawMinRse: number | null;
    medianRse: number | null;
    sample: { min: number | null; median: number | null; max: number | null };
    pctOver25: number;
    pctOver50: number;
  };
  headline: {
    /**
     * Summed over the SETTLED years only. The provisional final year is
     * excluded from every cumulative total on this site, so these are the
     * numbers the site may publish.
     */
    profitFeSum: number;
    appreciationSum: number;
    landShareDollarWeighted: number;
    landShareRateWeighted: number;
    meanRateEx: number;
    meanRateInc: number;
    /** What the provisional year would have added, reported but never folded in. */
    provisional: { year: number | null; profitFe: number | null; appreciation: number | null } | null;
    negativeAppreciationYears: number[];
    /** Region-years where capital appreciation itself was negative — computed,
     *  because the superficially similar "land value fell" count differs (277 vs 269). */
    negativeApprRegionYears: number;
    totalRegionYears: number;
    regionsUnderOnePercent: number;
    regionsNegative: Array<{ name: string; meanRateEx: number }>;
    /** The refutation attempt, made visible: the share for every start year. */
    startYearShares: Array<{ from: number; share: number; profitFe: number; appreciation: number }>;
    startYearShareMin: number | null;
    startYearShareMax: number | null;
    perFarm: MechanismRatios | null;
    perHectare: MechanismRatios | null;
  };
  spreadCoverage: { sizeLastYear: number; performanceLastYear: number };
}

export interface Cube {
  regions: string[];
  years: number[];
  variables: string[];
  values: (number | null)[][][];
  rse: (number | null)[][][];
}

export interface IndustryYear {
  year: number;
  rateEx: number | null;
  rateInc: number | null;
  cashIncome: number | null;
  businessProfit: number | null;
  profitFe: number | null;
  appreciation: number | null;
  receipts: number | null;
  costs: number | null;
  landValue: number | null;
  debt: number | null;
  equityRatio: number | null;
  population: number | null;
  area: number | null;
}

export interface IndustryData {
  years: number[];
  industries: string[];
  industrySeries: Record<string, IndustryYear[]>;
  states: string[];
  stateSeries: Record<string, Array<{ year: number; rateEx: number | null; rateInc: number | null }>>;
}

export interface BandYear {
  year: number;
  rateEx: number | null;
  rateInc: number | null;
  cashIncome: number | null;
  businessProfit: number | null;
  receipts: number | null;
  costs: number | null;
  landValue: number | null;
  debt: number | null;
  equityRatio: number | null;
  area: number | null;
  population: number | null;
}

export interface Spread {
  size: Record<string, BandYear[]>;
  performance: Record<string, BandYear[]>;
  /** These two files END EARLIER than everything else — 2023 and 2022. */
  sizeLastYear: number;
  performanceLastYear: number;
}
