// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Parser tests. Every one of these is pinned to a trap that exists in the real
// ABARES files — not a hypothetical.

import { describe, expect, it } from 'vitest';
import {
  V, splitCsvLine, parseCsv, numOrNull, normaliseRse, tierOf, rseTier, sampleTier,
  differenceIsMeaningful, waterfall, relDiff, landShare, indexLongFormat, getVal,
  RSE_BANDS, SAMPLE_BANDS, TIER_LABEL, RANKABLE_TIER,
} from '../pipeline/parse.mjs';

describe('the two rate-of-return variable names', () => {
  it('differ by four characters and are BOTH pinned exactly', () => {
    // This is the whole reason they are constants. A substring match on
    // "Rate of return" picks whichever comes first in the file and inverts the
    // site's entire headline, silently and with no error anywhere.
    expect(V.RATE_EX).toBe('Rate of return ex. capital appreciation (%)');
    expect(V.RATE_INC).toBe('Rate of return inc. capital appreciation (%)');
    expect(V.RATE_EX).not.toBe(V.RATE_INC);
  });

  it('a naive substring match would match both — which is the trap', () => {
    const naive = [V.RATE_EX, V.RATE_INC].filter((n) => n.startsWith('Rate of return'));
    expect(naive).toHaveLength(2);
  });
});

describe('splitCsvLine', () => {
  it('splits a plain row', () => {
    expect(splitCsvLine('Fertiliser ($),1990,NSW Riverina,12345,18'))
      .toEqual(['Fertiliser ($)', '1990', 'NSW Riverina', '12345', '18']);
  });

  it('honours quotes around a field containing a comma', () => {
    expect(splitCsvLine('"Tablelands (Northern, Central and Southern)",1990,5'))
      .toEqual(['Tablelands (Northern, Central and Southern)', '1990', '5']);
  });

  it('handles a doubled quote inside a quoted field', () => {
    expect(splitCsvLine('"a ""b"" c",1')).toEqual(['a "b" c', '1']);
  });

  it('preserves empty trailing fields — a blank RSE is data, not absence', () => {
    expect(splitCsvLine('Wheat receipts ($),1990,NSW Riverina,1000,')).toEqual(
      ['Wheat receipts ($)', '1990', 'NSW Riverina', '1000', '']);
  });
});

describe('parseCsv', () => {
  it('strips a UTF-8 BOM rather than welding it onto the first header', () => {
    const { header } = parseCsv('﻿Variable,Year,Value\nx,1990,1');
    expect(header[0]).toBe('Variable');
  });

  it('drops blank lines without emitting phantom rows', () => {
    const { rows } = parseCsv('Variable,Year\na,1990\n\nb,1991\n');
    expect(rows).toHaveLength(2);
  });
});

describe('numOrNull — blanks are never zero', () => {
  it('reads a number', () => {
    expect(numOrNull('1234.5')).toBe(1234.5);
    expect(numOrNull('-99')).toBe(-99);
  });

  it('returns null for a blank, NOT zero', () => {
    // 2,288 regional cells are blank, concentrated in the sparse northern
    // pastoral regions. Coercing them to 0 would give WA The Kimberley 342
    // fabricated zeroes and drag down every average it appears in.
    expect(numOrNull('')).toBeNull();
    expect(numOrNull('   ')).toBeNull();
    expect(numOrNull(null)).toBeNull();
    expect(numOrNull(undefined)).toBeNull();
  });

  it('returns null rather than NaN for junk', () => {
    expect(numOrNull('n/a')).toBeNull();
  });
});

describe('normaliseRse — the negative-RSE trap', () => {
  it('takes the magnitude, because the sign belongs to the estimate', () => {
    // The regional file really does carry RSEs down to -4,266, wherever the
    // underlying estimate is itself negative. Comparing a negative RSE against
    // a 25% threshold would silently mark the noisiest cells in the file as the
    // most reliable ones.
    expect(normaliseRse('-4266')).toBe(4266);
    expect(normaliseRse('-12')).toBe(12);
    expect(normaliseRse('28')).toBe(28);
  });

  it('a raw comparison would call -4266 "excellent" — the bug this prevents', () => {
    const raw = Number('-4266');
    expect(raw <= RSE_BANDS.GOOD).toBe(true);          // the bug
    expect(normaliseRse('-4266')! <= RSE_BANDS.GOOD).toBe(false); // the fix
  });

  it('a missing RSE is null, never zero', () => {
    expect(normaliseRse('')).toBeNull();
  });
});

describe('the evidence tier', () => {
  it('follows ABARES own 25/50 guidance on the RSE ladder', () => {
    expect(rseTier(10)).toBe(1);
    expect(rseTier(RSE_BANDS.GOOD)).toBe(1);
    expect(rseTier(26)).toBe(2);
    expect(rseTier(RSE_BANDS.CAUTION)).toBe(2);
    expect(rseTier(75)).toBe(3);
    expect(rseTier(140)).toBe(4);
  });

  it('treats a MISSING RSE as tier 4, never as reliable', () => {
    // 32,391 cells have no published RSE. Defaulting a missing error to zero
    // would promote every unmeasured cell to full confidence.
    expect(rseTier(null)).toBe(4);
  });

  it('degrades on sample size independently of the RSE', () => {
    expect(sampleTier(170)).toBe(1);
    expect(sampleTier(SAMPLE_BANDS.GOOD)).toBe(1);
    expect(sampleTier(20)).toBe(2);
    expect(sampleTier(5)).toBe(3);
    expect(sampleTier(null)).toBe(4);
  });

  it('takes the WORSE of the two ladders', () => {
    // A flattering error computed from five farms is not evidence of anything:
    // the error is estimated from the same five farms.
    expect(tierOf(100, 5, 5)).toBe(3);   // perfect RSE, five farms -> weak
    expect(tierOf(100, 90, 170)).toBe(3); // huge sample, poor RSE -> weak
    expect(tierOf(100, 5, 170)).toBe(1);  // both good -> firm
  });

  it('a blank VALUE beats everything and is tier 5', () => {
    expect(tierOf(null, 5, 170)).toBe(5);
  });

  it('only tiers 1 and 2 may enter a ranking', () => {
    expect(RANKABLE_TIER).toBe(2);
    expect(TIER_LABEL[3]).toBe('weak');
  });
});

describe('differenceIsMeaningful', () => {
  it('rejects a difference smaller than the combined survey error', () => {
    // Two estimates of ~$100k each carrying 20% error: a $400 gap between them
    // is noise, and drawing it in a colour that means "higher" is the commonest
    // way a survey chart lies.
    expect(differenceIsMeaningful(100_000, 20, 100_400, 20)).toBe(false);
  });

  it('accepts a difference that clears it', () => {
    expect(differenceIsMeaningful(100_000, 2, 140_000, 2)).toBe(true);
  });

  it('refuses to judge when either error is unpublished', () => {
    expect(differenceIsMeaningful(100_000, null, 10, 2)).toBe(false);
    expect(differenceIsMeaningful(null, 5, 10, 2)).toBe(false);
  });
});

describe('the accounting identities', () => {
  const byVar = new Map([
    [V.RECEIPTS, { v: 1_000_000, rse: 5 }],
    [V.COSTS, { v: 700_000, rse: 5 }],
    [V.CASH_INCOME, { v: 300_000, rse: 8 }],
    [V.DEPRECIATION, { v: 60_000, rse: 6 }],
    [V.IMPUTED_LABOUR, { v: 90_000, rse: 6 }],
    [V.STOCK_BUILDUP, { v: 10_000, rse: 40 }],
    [V.BUSINESS_PROFIT, { v: 160_000, rse: 15 }],
    [V.PROFIT_FE, { v: 200_000, rse: 15 }],
    [V.CAPITAL_APPRECIATION, { v: 500_000, rse: 30 }],
    [V.PROFIT_FE_INC, { v: 700_000, rse: 25 }],
  ]);

  it('cash income closes to receipts minus costs', () => {
    const w = waterfall(byVar);
    expect(relDiff(w.cashIncome, w.receipts! - w.costs!)).toBeLessThan(0.001);
  });

  it('business profit closes after depreciation, imputed labour and stock', () => {
    const w = waterfall(byVar);
    expect(relDiff(w.businessProfit, w.cashIncome! - w.depreciation! - w.imputedLabour! + w.stockBuildup!))
      .toBeLessThan(0.001);
  });

  it('the final return closes to profit at full equity plus appreciation', () => {
    const w = waterfall(byVar);
    expect(relDiff(w.profitFeInc, w.profitFe! + w.appreciation!)).toBeLessThan(0.001);
  });

  it('relDiff is scale-relative so a $1 gap on $1m is not a violation', () => {
    expect(relDiff(1_000_000, 1_000_001)).toBeLessThan(0.0001);
    expect(relDiff(100, 200)).toBeGreaterThan(0.4);
  });
});

describe('landShare', () => {
  it('reproduces the national figure', () => {
    expect(landShare(2_806_530, 8_469_530)).toBeCloseTo(75.11, 1);
  });

  it('refuses to divide when the total is not positive', () => {
    // Over a window where the two components cancel, "share of the total" is
    // not a meaningful quantity and printing one is worse than printing nothing.
    expect(landShare(100, -100)).toBeNull();
    expect(landShare(-500, 100)).toBeNull();
  });

  it('returns null on missing input rather than guessing', () => {
    expect(landShare(null, 100)).toBeNull();
  });
});

describe('indexLongFormat', () => {
  const rows = [
    { Variable: 'A', Year: '1990', Region: 'X', Value: '10', RSE: '5' },
    { Variable: 'B', Year: '1990', Region: 'X', Value: '', RSE: '' },
    { Variable: 'A', Year: '1991', Region: 'X', Value: '20', RSE: '-30' },
    { Variable: 'A', Year: 'not-a-year', Region: 'X', Value: '99', RSE: '1' },
  ];

  it('indexes by group, year and variable', () => {
    const idx = indexLongFormat(rows, 'Region');
    expect(getVal(idx.get('X')!.get(1990)!, 'A')).toBe(10);
    expect(getVal(idx.get('X')!.get(1991)!, 'A')).toBe(20);
  });

  it('keeps a blank value as null', () => {
    const idx = indexLongFormat(rows, 'Region');
    expect(getVal(idx.get('X')!.get(1990)!, 'B')).toBeNull();
  });

  it('normalises the RSE sign on the way in', () => {
    const idx = indexLongFormat(rows, 'Region');
    expect(idx.get('X')!.get(1991)!.get('A')!.rse).toBe(30);
  });

  it('drops a row whose year is not a number rather than creating a NaN bucket', () => {
    const idx = indexLongFormat(rows, 'Region');
    expect([...idx.get('X')!.keys()].every(Number.isFinite)).toBe(true);
  });
});
