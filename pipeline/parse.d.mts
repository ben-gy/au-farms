// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Types for pipeline/parse.mjs.
//
// parse.mjs is deliberately plain JavaScript with NO dependencies and no file
// access, so the test suite can import it directly and so it can run under bare
// node in the data workflow. This declaration file is how the TypeScript tests
// get type checking against it without dragging the pipeline into the build.

export interface Cell { v: number | null; rse: number | null }
export type Tier = 1 | 2 | 3 | 4 | 5;

export const V: Record<string, string>;
export const ENTERPRISE_LINES: Array<{ key: string; variable: string; label: string; group: string }>;
export const COST_LINES: Array<{ key: string; variable: string; label: string; group: string }>;

export const RSE_BANDS: { GOOD: number; CAUTION: number; POOR: number };
export const SAMPLE_BANDS: { GOOD: number; FAIR: number; POOR: number };
export const MIN_SAMPLE: number;
export const TIER_LABEL: Record<number, string>;
export const RANKABLE_TIER: number;

export function splitCsvLine(line: string): string[];
export function parseCsv(text: string): { header: string[]; rows: Array<Record<string, string>> };
export function numOrNull(s: unknown): number | null;
export function normaliseRse(s: unknown): number | null;

export function rseTier(rse: number | null): Tier;
export function sampleTier(sample: number | null): Tier;
export function tierOf(value: number | null, rse: number | null, sample: number | null | undefined): Tier;
export function differenceIsMeaningful(
  v1: number | null, rse1: number | null, v2: number | null, rse2: number | null,
): boolean;

export function indexLongFormat(
  rows: Array<Record<string, string>>, groupKey?: string,
): Map<string, Map<number, Map<string, Cell>>>;
export function getVal(byVar: Map<string, Cell> | undefined, name: string): number | null;
export function getRse(byVar: Map<string, Cell> | undefined, name: string): number | null;

export interface Waterfall {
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
}
export function waterfall(byVar: Map<string, Cell> | undefined): Waterfall;
export function relDiff(a: number | null, b: number | null): number | null;
export function landShare(profitFeSum: number | null, appreciationSum: number | null): number | null;
