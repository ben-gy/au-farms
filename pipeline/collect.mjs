// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 Ben Richardson <hi@ben.gy>
//
// Download the ABARES Farm Data Portal historical estimate files and the AAGIS
// region boundaries, and cache them under pipeline/cache/ (gitignored).
//
// Everything here is a plain static path on agriculture.gov.au. That is not an
// accident and it is the reason this source was chosen over several rivals: the
// ABARES fisheries and forestry workbooks hide behind rotating SirsiDynix asset
// ids that have to be scraped out of a landing page on every run, and a scrape
// that silently returns last year's file is the worst failure mode a data
// pipeline has. These URLs are stable, so discovery is a constant.
//
// The boundary file is a real ESRI shapefile and is converted with mapshaper —
// never by hand. Hand-authored map geometry is an automatic fail in this fleet.

import { mkdir, writeFile, readFile, stat } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const run = promisify(execFile);
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const CACHE = resolve(ROOT, 'pipeline/cache');

const BASE = 'https://www.agriculture.gov.au/sites/default/files/documents';

/** The five estimate files. `key` is what the rest of the pipeline calls them. */
export const CSV_SOURCES = [
  { key: 'regional', file: 'fdp-regional-historical.csv', minBytes: 8_000_000 },
  { key: 'national', file: 'fdp-national-historical.csv', minBytes: 1_000_000 },
  { key: 'state', file: 'fdp-state-historical.csv', minBytes: 8_000_000 },
  { key: 'size', file: 'fdp-performance-by-size.csv', minBytes: 3_000_000 },
  { key: 'performance', file: 'fdp-BySize-ByPerformance.csv', minBytes: 50_000 },
];

const SHAPE = { file: 'aagis_asgs16v1_g5a.shp_.zip', minBytes: 2_000_000 };

/**
 * Simplification percentage for the boundary file.
 *
 * 8% lands at ~517 KB and ~24,400 vertices across the 32 polygons — real
 * coastline, fast to load. 4% (301 KB) starts to visibly straighten the
 * Queensland coast; 15% (868 KB) buys nothing a reader can see. The floor that
 * matters is the fleet rule: a boundary file under 50 KB, or a polygon with
 * fewer than ~50 vertices, means somebody drew it by hand.
 */
const SIMPLIFY_PCT = 8;

/**
 * Headers shaped like a real browser navigation.
 *
 * agriculture.gov.au sits behind a CDN that is markedly happier with a
 * browser-shaped request. This is not evasion — the files are public and CC BY
 * 4.0 — it avoids a default-UA tarpit that silently hangs rather than refusing.
 * The Sec-Fetch-* set matters: the same request without them has been observed
 * to hang from a datacentre IP while succeeding from a laptop.
 */
const BROWSER_HEADERS = {
  'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
  'Accept-Language': 'en-AU,en-GB;q=0.9,en;q=0.8',
  'Cache-Control': 'no-cache',
  'Pragma': 'no-cache',
  'Sec-Fetch-Dest': 'document',
  'Sec-Fetch-Mode': 'navigate',
  'Sec-Fetch-Site': 'none',
  'Sec-Fetch-User': '?1',
  'Upgrade-Insecure-Requests': '1',
};

async function fetchWithRetry(url, { attempts = 4, timeoutMs = 120_000 } = {}) {
  let lastErr;
  for (let i = 0; i < attempts; i++) {
    // An explicit AbortController rather than relying on the platform default:
    // undici's default gives up long before a 12 MB file crosses a slow link,
    // and the failure looks identical to a refusal.
    const ac = new AbortController();
    const timer = setTimeout(() => ac.abort(), timeoutMs);
    try {
      const res = await fetch(url, { headers: BROWSER_HEADERS, redirect: 'follow', signal: ac.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (err) {
      lastErr = err;
      const wait = 3000 * 2 ** i;
      const cause = err?.cause?.code ?? err?.cause?.message ?? err?.name ?? '';
      process.stdout.write(`  retry ${i + 1}/${attempts} after ${wait}ms — ${err.message}${cause ? ` (${cause})` : ''}\n`);
      await new Promise((r) => setTimeout(r, wait));
    } finally {
      clearTimeout(timer);
    }
  }
  throw lastErr;
}

/**
 * A size floor on every download.
 *
 * A CDN error page is a 200 with a short HTML body, and a truncated CSV parses
 * perfectly — it just quietly contains fewer years. Asserting a minimum byte
 * count is the cheapest way to turn both into a loud failure.
 */
function assertSize(name, buf, minBytes) {
  if (buf.length < minBytes) {
    throw new Error(`${name} is ${buf.length} bytes, expected at least ${minBytes} — refusing a truncated or error-page download`);
  }
  const head = buf.subarray(0, 200).toString('latin1').toLowerCase();
  if (head.includes('<!doctype html') || head.includes('<html')) {
    throw new Error(`${name} looks like an HTML page, not data`);
  }
}

async function main() {
  await mkdir(CACHE, { recursive: true });
  const force = process.argv.includes('--force');

  for (const src of CSV_SOURCES) {
    const out = resolve(CACHE, `${src.key}.csv`);
    if (!force) {
      try {
        const s = await stat(out);
        if (s.size >= src.minBytes) {
          process.stdout.write(`cached  ${src.key} (${s.size.toLocaleString()} bytes)\n`);
          continue;
        }
      } catch { /* not cached yet */ }
    }
    process.stdout.write(`fetch   ${src.file}\n`);
    const buf = await fetchWithRetry(`${BASE}/${src.file}`);
    assertSize(src.key, buf, src.minBytes);
    await writeFile(out, buf);
    process.stdout.write(`  wrote ${buf.length.toLocaleString()} bytes\n`);
  }

  // ── boundaries ──────────────────────────────────────────────────────────
  const zipPath = resolve(CACHE, 'aagis.zip');
  let haveZip = false;
  if (!force) {
    try { haveZip = (await stat(zipPath)).size >= SHAPE.minBytes; } catch { /* no */ }
  }
  if (!haveZip) {
    process.stdout.write(`fetch   ${SHAPE.file}\n`);
    const buf = await fetchWithRetry(`${BASE}/${SHAPE.file}`);
    assertSize('aagis.zip', buf, SHAPE.minBytes);
    await writeFile(zipPath, buf);
  } else {
    process.stdout.write('cached  aagis.zip\n');
  }

  const shpDir = resolve(CACHE, 'aagis');
  await mkdir(shpDir, { recursive: true });
  await run('unzip', ['-o', '-q', zipPath, '-d', shpDir]);

  const geoOut = resolve(ROOT, 'public/data/regions.geojson');
  await mkdir(dirname(geoOut), { recursive: true });
  process.stdout.write(`mapshaper simplify ${SIMPLIFY_PCT}%\n`);
  // `-clean` repairs the self-intersections simplification introduces on the
  // more convoluted coastal polygons. Without it Leaflet still renders, but the
  // slivers show up as hairline artefacts along the Queensland coast.
  await run('npx', [
    'mapshaper', resolve(shpDir, 'aagis_asgs16v1_g5a.shp'),
    '-simplify', `${SIMPLIFY_PCT}%`, 'keep-shapes',
    '-clean',
    '-o', 'precision=0.0001', 'format=geojson', geoOut,
  ], { cwd: ROOT, maxBuffer: 64 * 1024 * 1024 });

  const geo = JSON.parse(await readFile(geoOut, 'utf8'));
  if (geo.features.length !== 32) {
    throw new Error(`expected 32 AAGIS regions, mapshaper produced ${geo.features.length}`);
  }
  const bytes = (await stat(geoOut)).size;
  if (bytes < 50_000) {
    throw new Error(`regions.geojson is only ${bytes} bytes — a boundary file that small is hand-drawn, not real`);
  }
  process.stdout.write(`  wrote regions.geojson: ${geo.features.length} regions, ${bytes.toLocaleString()} bytes\n`);
  process.stdout.write('collect: done\n');
}

main().catch((err) => {
  process.stderr.write(`collect failed: ${err.stack ?? err}\n`);
  process.exit(1);
});
