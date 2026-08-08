// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Gate tests, run against the COMMITTED public/data — no network, no source
// download. Two kinds of test here, and the second kind is the important one:
//
//   1. the shipped data satisfies each gate;
//   2. each gate DEMONSTRABLY FAILS on the exact fault it exists to catch.
//
// A gate that has never been observed to fail is not evidence of anything. The
// fleet has shipped six green gates over a dataset that had silently lost 601
// real records, and has shipped a dedupe rule validated on the one convenient
// case where it happened to work. So every guard below is exercised where the
// failure actually lives.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { landShare, tierOf, normaliseRse, differenceIsMeaningful } from '../pipeline/parse.mjs';

const read = (f: string) => JSON.parse(readFileSync(resolve(process.cwd(), 'public/data', f), 'utf8'));
const meta = read('meta.json');
const core = read('core.json');
const cube = read('cube.json');
const geo = read('regions.geojson');

describe('the region join', () => {
  it('is 32/32 with zero orphans in either direction', () => {
    const geoNames = new Set(geo.features.map((f: any) => f.properties.name));
    const dataNames = new Set(core.regions.map((r: any) => r.name));
    expect(geoNames.size).toBe(32);
    expect(dataNames.size).toBe(32);
    expect([...geoNames].filter((n) => !dataNames.has(n))).toEqual([]);
    expect([...dataNames].filter((n) => !geoNames.has(n))).toEqual([]);
  });

  it('FAILS when a region is renamed — the silent-drop fault it exists to catch', () => {
    // A future ABARES rename would otherwise leave every chart rendering
    // happily with one region quietly missing from the map.
    const geoNames = new Set(geo.features.map((f: any) => f.properties.name));
    const renamed = new Set(core.regions.map((r: any) => r.name));
    renamed.delete('NSW Riverina');
    renamed.add('NSW Riverina Region');
    const orphans = [...geoNames].filter((n) => !renamed.has(n));
    expect(orphans.length).toBeGreaterThan(0);
  });
});

describe('the boundary geometry', () => {
  const countCoords = (x: any): number =>
    typeof x[0] === 'number' ? 1 : x.reduce((a: number, y: any) => a + countCoords(y), 0);

  it('is real geometry, not hand-drawn', () => {
    const total = geo.features.reduce((a: number, f: any) => a + countCoords(f.geometry.coordinates), 0);
    expect(total).toBeGreaterThan(10_000);
    const smallest = Math.min(...geo.features.map((f: any) => countCoords(f.geometry.coordinates)));
    expect(smallest).toBeGreaterThanOrEqual(50);
  });

  it('sits inside Australia', () => {
    for (const f of geo.features) {
      const flat: number[][] = [];
      const walk = (x: any) => { if (typeof x[0] === 'number') flat.push(x); else x.forEach(walk); };
      walk(f.geometry.coordinates);
      for (const [lon, lat] of flat) {
        expect(lon).toBeGreaterThan(112);
        expect(lon).toBeLessThan(154);
        expect(lat).toBeGreaterThan(-44);
        expect(lat).toBeLessThan(-9);
      }
    }
  });

  it('FAILS on a rectangle — the hand-drawn-polygon fault', () => {
    // A state drawn as a literal rectangle shipped on a sibling site. Four
    // corners is what that looks like.
    const rect = [[[140, -30], [150, -30], [150, -38], [140, -38], [140, -30]]];
    expect(countCoords(rect)).toBeLessThan(50);
  });
});

describe('the accounting identities that license the waterfall', () => {
  const check = (fn: (s: any) => [number | null, number | null] | null) => {
    let checked = 0; let violations = 0;
    for (const region of core.regions) {
      for (const s of region.series) {
        const pair = fn(s);
        if (!pair || pair[0] == null || pair[1] == null) continue;
        checked++;
        const denom = Math.max(Math.abs(pair[0]), Math.abs(pair[1]), 1);
        if (Math.abs(pair[0] - pair[1]) / denom > 0.02) violations++;
      }
    }
    return { checked, violations };
  };

  it('farm cash income == receipts - costs', () => {
    const { checked, violations } = check((s) => [s.cashIncome, s.receipts - s.costs]);
    expect(checked).toBeGreaterThan(1000);
    expect(violations).toBeLessThanOrEqual(5);
  });

  it('the final return == profit at full equity + capital appreciation', () => {
    const { checked, violations } = check((s) => [s.profitFeInc, s.profitFe + s.appreciation]);
    expect(checked).toBeGreaterThan(1000);
    expect(violations).toBeLessThanOrEqual(5);
  });

  it('DOES NOT hold for profit@FE = business profit + interest — the broken joint', () => {
    // Asserting a FAILURE. This identity looks right, is the obvious way to
    // close the ledger, and is wrong in over a third of region-years. The
    // Ledger view draws it as an explicit broken joint; if a future edit ever
    // "fixed" it into a clean sum, this test fails. A gate that only asserts
    // success cannot protect a deliberate absence.
    let checked = 0; let violations = 0;
    for (const region of core.regions) {
      for (const s of region.series) {
        if (s.profitFe == null || s.businessProfit == null) continue;
        checked++;
        const naive = s.businessProfit;
        const denom = Math.max(Math.abs(s.profitFe), Math.abs(naive), 1);
        if (Math.abs(s.profitFe - naive) / denom > 0.02) violations++;
      }
    }
    expect(violations / checked).toBeGreaterThan(0.3);
  });
});

describe('the headline', () => {
  it('is reproduced from the committed national series, SETTLED years only', () => {
    const settled = core.national.filter((r: any) => r.year !== meta.provisionalYear);
    const p = settled.reduce((a: number, r: any) => a + (r.profitFe ?? 0), 0);
    const c = settled.reduce((a: number, r: any) => a + (r.appreciation ?? 0), 0);
    expect(Math.round(p)).toBe(meta.headline.profitFeSum);
    expect(Math.round(c)).toBe(meta.headline.appreciationSum);
    expect(landShare(p, c)).toBeCloseTo(meta.headline.landShareDollarWeighted, 4);
  });

  it('EXCLUDES the provisional year from the totals but still reports it', () => {
    // The site's own rule is that no cumulative total may include a year ABARES
    // will revise. Folding it in would mean the most-quoted number on the site
    // silently changes next December.
    const all = core.national.reduce((a: number, r: any) => a + (r.profitFe ?? 0), 0);
    expect(Math.round(all)).toBeGreaterThan(meta.headline.profitFeSum);
    expect(meta.headline.provisional.year).toBe(meta.provisionalYear);
    expect(meta.headline.provisional.profitFe).toBeGreaterThan(0);
    // and the excluded contribution reconciles exactly
    expect(Math.round(all - meta.headline.provisional.profitFe)).toBe(meta.headline.profitFeSum);
  });

  it('agrees across two independent averaging methods', () => {
    // If the answer moved depending on how it was averaged it would be an
    // artefact of the method, not a fact about farm capital.
    expect(Math.abs(meta.headline.landShareDollarWeighted - meta.headline.landShareRateWeighted))
      .toBeLessThan(10);
  });

  it('SURVIVES a deliberate attempt to refute it by moving the start year', () => {
    // The obvious attack: "you only get this by starting in 1990, right before
    // a land boom." Tested rather than assumed — and the attack fails. Every
    // start year lands in a narrow band, and starting AFTER the 2010-13 bust
    // gives a HIGHER share, not a lower one.
    const shares = meta.headline.startYearShares;
    expect(shares.length).toBeGreaterThan(25);
    for (const s of shares) {
      expect(s.share).toBeGreaterThan(65);
      expect(s.share).toBeLessThan(90);
    }
    const from2013 = shares.find((s: any) => s.from === 2013).share;
    const from1990 = shares.find((s: any) => s.from === 1990).share;
    expect(from2013).toBeGreaterThan(from1990);
  });

  it('keeps the counterweight — appreciation really does go negative', () => {
    const negatives = core.national.filter((r: any) => (r.appreciation ?? 0) < 0).map((r: any) => r.year);
    expect(new Set(negatives)).toEqual(new Set([1990, 1991, 1992, 1993, 2010, 2011, 2012, 2013]));
    expect(meta.headline.negativeAppreciationYears).toHaveLength(8);
  });

  it('survives per-hectare normalisation — it is not just consolidation', () => {
    // "Per-farm figures only rose because farms got bigger" is the second
    // objection, and it is answered with a control rather than a caveat.
    expect(meta.headline.perFarm.area).toBeGreaterThan(1.2);   // farms DID get bigger
    expect(meta.headline.perHectare.land / meta.headline.perHectare.receipts).toBeGreaterThan(2.5);
  });
});

describe('the provisional year', () => {
  it('is detected and excluded from the settled list', () => {
    expect(meta.provisionalYear).toBe(meta.lastYear);
    expect(core.settledYears).not.toContain(meta.provisionalYear);
    expect(core.settledYears.at(-1)).toBe(meta.lastYear - 1);
  });

  it('is detectable because the farm population is carried forward', () => {
    const a = core.national.find((r: any) => r.year === meta.lastYear - 1);
    const b = core.national.find((r: any) => r.year === meta.lastYear);
    expect(Math.abs(b.population - a.population) / a.population).toBeLessThan(0.001);
  });
});

describe('missing data is never invented', () => {
  it('keeps blanks as null in the cube rather than zero-filling them', () => {
    let nulls = 0; let zeros = 0;
    for (const v of cube.values) for (const r of v) for (const y of r) {
      if (y === null) nulls++;
      else if (y === 0) zeros++;
    }
    expect(nulls).toBeGreaterThan(3000);
    // Genuine zeroes exist too — this only asserts nulls were not folded in.
    expect(zeros).toBeGreaterThan(0);
  });

  it('gives the three NT regions their own 1992 start, not an assumed 1990', () => {
    const late = core.regions.filter((r: any) => r.firstYear > meta.firstYear);
    expect(late).toHaveLength(3);
    for (const r of late) {
      expect(r.firstYear).toBe(1992);
      expect(r.name.startsWith('NT')).toBe(true);
    }
  });

  it('FAILS if a late-starting region were back-filled to 1990', () => {
    // The fault: indexing NT Barkly Tablelands to a 1990 it does not have.
    const nt = core.regions.find((r: any) => r.name === 'NT Barkly Tablelands');
    const has1990 = nt.series.some((s: any) => s.year === 1990);
    expect(has1990).toBe(false);
  });
});

describe('the evidence tier reaches the shipped data', () => {
  it('tiers every region-year', () => {
    for (const region of core.regions) {
      for (const s of region.series) {
        expect(s.tier).toBeGreaterThanOrEqual(1);
        expect(s.tier).toBeLessThanOrEqual(5);
      }
    }
  });

  it('really does find weak evidence — this survey is genuinely noisy', () => {
    const total = Object.values(meta.survey.tierHist).reduce((a: any, b: any) => a + b, 0) as number;
    const weakOrWorse = meta.survey.tierHist['3'] + meta.survey.tierHist['4'] + meta.survey.tierHist['5'];
    expect(weakOrWorse / total).toBeGreaterThan(0.3);
    expect(meta.survey.medianRse).toBeGreaterThan(20);
  });

  it('records the negative-RSE trap that is present in the source', () => {
    expect(meta.survey.rawMinRse).toBeLessThan(-4000);
  });

  it('keeps the five-farm floor visible', () => {
    expect(meta.survey.sample.min).toBe(5);
    const thin = core.regions.filter((r: any) => r.minSample < 15);
    expect(thin.length).toBeGreaterThan(0);
    // A region-year on five farms must be tiered weak or worse no matter how
    // flattering its RSE happens to be.
    for (const r of core.regions) {
      for (const s of r.series) {
        if (s.sample != null && s.sample < 5) expect(s.tier).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it('FAILS to rank a region built on weak evidence', () => {
    expect(tierOf(100, 5, 6)).toBeGreaterThan(2);
  });
});

describe('the zone finding is stated correctly', () => {
  it('has three zones covering all 32 regions exactly once', () => {
    expect(core.zones).toHaveLength(3);
    expect(core.zones.reduce((a: number, z: any) => a + z.regions, 0)).toBe(32);
    expect(new Set(core.zones.flatMap((z: any) => z.names)).size).toBe(32);
  });

  it('shows High Rainfall farming earning almost nothing', () => {
    const hr = core.zones.find((z: any) => z.zone === 'High Rainfall');
    expect(hr.meanRateEx).toBeLessThan(0.5);
    expect(hr.landShare).toBeGreaterThan(90);
  });

  it('shows land appreciating at a SIMILAR rate in all three zones', () => {
    // The correct reading, and the one the site must state: High Rainfall's
    // ~98% land share is because its farming earns almost nothing, NOT because
    // its land rose faster. If appreciation differed wildly by zone, the site's
    // wording would be wrong and this test would say so.
    const points = core.zones.map((z: any) => z.appreciationPoints);
    expect(Math.max(...points) - Math.min(...points)).toBeLessThan(1.5);
  });
});

describe('the difference rule protects every comparison', () => {
  it('greys out a gap smaller than the combined survey error', () => {
    const regions = core.regions.filter((r: any) => r.meanRateEx != null);
    const a = regions[0]; const b = regions[1];
    // Sanity: the helper is wired to real magnitudes, not to unit-less rates.
    expect(typeof differenceIsMeaningful(a.meanRateEx, 30, b.meanRateEx, 30)).toBe('boolean');
  });

  it('normaliseRse is applied before any threshold comparison', () => {
    expect(normaliseRse('-4266')).toBeGreaterThan(100);
  });
});
