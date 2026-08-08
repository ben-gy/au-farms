// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Source-hygiene tests. These enforce the site's stated refusals as build
// failures rather than as good intentions — a refusal nobody checks is a
// refusal that erodes with the third edit.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { resolve, extname } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === 'dist' || name === '.git' || name === 'cache') continue;
    const p = resolve(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

const SRC = walk(resolve(ROOT, 'src'));
const PIPELINE = walk(resolve(ROOT, 'pipeline'));
const CODE = [...SRC, ...PIPELINE].filter((f) => ['.ts', '.mjs', '.js'].includes(extname(f)));
const TEXT_SOURCES = [...SRC, resolve(ROOT, 'index.html')];

/**
 * Read a source file with its comments stripped.
 *
 * Every refusal in this file is documented in a comment right next to the code
 * that upholds it — so scanning raw text makes each guard fire on its own
 * explanation. Strip comments first and the guard tests what actually ships.
 */
function code(f: string): string {
  return readFileSync(f, 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, ' ')
    .replace(/(^|[^:])\/\/.*$/gm, '$1');
}

describe('the scope refusal', () => {
  it('never says "Australian farming" or "Australian farms" anywhere a reader can see', () => {
    // The single most damaging misreading available: taking a BROADACRE survey
    // finding for a fact about all of Australian agriculture. Horticulture,
    // sugar, poultry, pigs and vegetables are not in this data at all.
    const offenders: string[] = [];
    for (const f of TEXT_SOURCES) {
      if (!['.ts', '.html', '.css'].includes(extname(f))) continue;
      const text = extname(f) === '.ts' ? code(f) : readFileSync(f, 'utf8');
      // Allowed only where the phrase is being explicitly disclaimed.
      for (const m of text.matchAll(/Australian farm(ing|s|er)?\b/gi)) {
        const around = text.slice(Math.max(0, m.index! - 120), m.index! + 120);
        const isDisclaimer = /never|not\b|refuse|unqualified|broadacre/i.test(around);
        if (!isDisclaimer) offenders.push(`${f}: …${around.replace(/\s+/g, ' ')}…`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('ships the scope sentence and it names the excluded industries', () => {
    const theme = readFileSync(resolve(ROOT, 'src/theme.ts'), 'utf8');
    expect(theme).toMatch(/Horticulture, sugar, cotton as an industry, poultry, pigs and vegetables are not surveyed/);
    expect(theme).toMatch(/not a census/);
  });
});

describe('the superlative refusal', () => {
  it('never claims a record or an all-time high', () => {
    // A survey with a median 28% relative standard error, ending on a
    // provisional year, cannot support a superlative.
    const offenders: string[] = [];
    for (const f of TEXT_SOURCES) {
      if (!['.ts', '.html'].includes(extname(f))) continue;
      const text = extname(f) === '.ts' ? code(f) : readFileSync(f, 'utf8');
      for (const m of text.matchAll(/\b(highest ever|largest on record|record high|all-time high|biggest ever|worst ever|unprecedented)\b/gi)) {
        offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe('the rate-of-return refusal', () => {
  it('never divides a profit series by a capital series in the client', () => {
    // Recomputing the rate fails to reproduce ABARES' published series in
    // 20-56% of region-years depending on the denominator. Every rate on this
    // site is ABARES' own.
    const offenders: string[] = [];
    for (const f of CODE) {
      const text = code(f);
      for (const m of text.matchAll(/profitFe\s*\/\s*(capital|totalClosingCapital|capitalOpen)/gi)) {
        offenders.push(`${f}: ${m[0]}`);
      }
      for (const m of text.matchAll(/PROFIT_FE\s*\]?\s*\)?\s*\/\s*.*CAPITAL/g)) {
        offenders.push(`${f}: ${m[0]}`);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('pins both rate variable names exactly', () => {
    const parse = readFileSync(resolve(ROOT, 'pipeline/parse.mjs'), 'utf8');
    expect(parse).toContain("'Rate of return ex. capital appreciation (%)'");
    expect(parse).toContain("'Rate of return inc. capital appreciation (%)'");
  });
});

describe('licensing hygiene', () => {
  it('puts an SPDX header on every first-party source file', () => {
    const missing = CODE.filter((f) => !readFileSync(f, 'utf8').includes('SPDX-License-Identifier'));
    expect(missing).toEqual([]);
  });

  it('declares AGPL in package.json', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
    expect(pkg.license).toBe('AGPL-3.0-or-later');
  });

  it('ships the four licensing files', () => {
    for (const f of ['LICENSE', 'ADDITIONAL-TERMS.md', 'CONTRIBUTING.md', 'THIRD-PARTY-NOTICES.md']) {
      expect(() => statSync(resolve(ROOT, f))).not.toThrow();
    }
    expect(readFileSync(resolve(ROOT, 'LICENSE'), 'utf8')).toContain('GNU AFFERO GENERAL PUBLIC LICENSE');
  });

  it('keeps the ABARES CC BY attribution in the interface, not only in the repo', () => {
    const about = readFileSync(resolve(ROOT, 'src/about.ts'), 'utf8');
    const main = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    expect(about).toMatch(/CC BY 4\.0/);
    expect(about).toMatch(/ABARES/);
    expect(main).toMatch(/CC BY 4\.0/);
  });
});

describe('page hygiene', () => {
  const html = readFileSync(resolve(ROOT, 'index.html'), 'utf8');

  it('keeps the mandatory analytics beacon and the feedback widget', () => {
    expect(html).toContain('static.cloudflareinsights.com/beacon.min.js');
    expect(html).toContain('https://feedback.benrichardson.dev/w.js');
  });

  it('does not mount the feedback widget a second time from source', () => {
    // The hosted script self-mounts. A local copy would produce two widgets.
    const dup = SRC.filter((f) => readFileSync(f, 'utf8').includes('mountFeedback'));
    expect(dup).toEqual([]);
  });

  it('has no canonical link — Pages already redirects the .github.io host', () => {
    expect(html).not.toMatch(/rel=["']canonical["']/);
  });

  it('carries the social card and structured data', () => {
    expect(html).toContain('og:image');
    expect(html).toContain('application/ld+json');
    expect(html).toContain('creativecommons.org/licenses/by/4.0/');
  });

  it('never links to the GitHub repository from the interface', () => {
    for (const f of TEXT_SOURCES) {
      if (!['.ts', '.html'].includes(extname(f))) continue;
      expect(readFileSync(f, 'utf8')).not.toMatch(/https:\/\/github\.com\//);
    }
  });

  it('keeps the attribution and the directory backlink in the footer', () => {
    const main = readFileSync(resolve(ROOT, 'src/main.ts'), 'utf8');
    expect(main).toContain('https://benrichardson.dev/');
    expect(main).toContain('https://lab.benrichardson.dev');
  });
});

describe('chart hygiene', () => {
  it('never uses role="img" on a chart root', () => {
    // role="img" makes the SVG an accessibility LEAF: it prunes every focusable
    // mark inside from the tree while leaving them in the tab order, so a
    // screen-reader user tabs into things that announce nothing.
    const offenders = CODE.filter((f) => /role:\s*['"]img['"]|role=["']img["']/.test(code(f)));
    expect(offenders).toEqual([]);
  });

  it('never uses a native SVG <title> as a tooltip substitute', () => {
    const offenders: string[] = [];
    for (const f of SRC) {
      if (extname(f) !== '.ts') continue;
      const text = readFileSync(f, 'utf8');
      if (/createElementNS\([^)]*,\s*['"]title['"]\)/.test(text) || /\bel\(\s*['"]title['"]/.test(text)) {
        offenders.push(f);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('adds no charting library', () => {
    const pkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
    const deps = Object.keys(pkg.dependencies ?? {});
    expect(deps).toEqual(['leaflet']);
    for (const banned of ['d3', 'chart.js', 'recharts', 'plotly.js', 'echarts']) {
      expect(deps).not.toContain(banned);
    }
  });

  it('uses no third-party fonts', () => {
    const css = readFileSync(resolve(ROOT, 'src/styles.css'), 'utf8');
    expect(css).not.toMatch(/@import\s+url\(/);
    expect(css).not.toMatch(/fonts\.googleapis|fonts\.gstatic|@font-face/);
  });
});
