// One game's ads, for the dashboard's ad lookup: its Meta ads running now, its developer's Google ads, and its ads on
// TikTok's top ads lists from the last ads/collect.mjs (data/ads.json).
// Usage (from the workspace): node "$S/ads/lookup.mjs" "<game>" [--dev "<developer>"] [--url <its store page>]
//   With no --dev it finds the developer (this run's out/*.csv, then the store page, then App Store and Steam search);
//   the lookup goes on without one if none is found.
//   → data/ads-search/<key>.json, pictures in out/img/ads/. dashboard/build.mjs embeds every saved lookup.
// Meta needs Playwright (optional, see ads/lib.mjs); without it the lookup has Google and TikTok only.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { adsFor, devFor, closeBrowser, hasBrowser, keep, lookupKey, BROWSER_HINT } from './lib.mjs';
import { readCsv } from '../shared/mentions.mjs';

const args = process.argv.slice(2);
const di = args.indexOf('--dev'), ui = args.indexOf('--url');
let dev = di >= 0 ? (args[di + 1] || '').trim() : '';
const url = ui >= 0 ? (args[ui + 1] || '').trim() : '';
const name = args.filter((a, i) => !a.startsWith('--') && !(di >= 0 && i === di + 1) && !(ui >= 0 && i === ui + 1)).join(' ').trim();
if (!name) { console.error('usage: lookup.mjs "<game>" [--dev "<developer>"]'); process.exit(1); }

let devFrom = dev ? 'you' : '';
if (!dev) {
  const rows = [['ads_games', 'dev'], ['ios_games', 'dev'], ['android_games', 'dev'], ['hits', 'publisher'], ['hits', 'developer'], ['rising', 'by'], ['roblox_games', 'creator']]
    .flatMap(([f, k]) => readCsv(`out/${f}.csv`).map((r) => ({ name: r.name, dev: r[k] })));
  const d = await devFor(name, { rows, url });
  dev = d.dev || ''; devFrom = d.from || '';
  console.log(dev ? `Developer: ${dev} (from ${devFrom})` : 'Developer: not found; looking up by the game name only');
}
const browser = await hasBrowser();
if (!browser) console.log(`No headless browser: Google and TikTok only. ${BROWSER_HINT}`);
const tiktokAds = existsSync('data/ads.json') ? JSON.parse(readFileSync('data/ads.json', 'utf8')).tiktok || [] : [];
const r = await adsFor({ name, dev }, { tiktokAds, browser });
await closeBrowser();

// the pictures the page shows, saved (Meta's and TikTok's links expire; Google's last, but are kept too)
if (r.meta) { r.meta.ads = r.meta.ads.slice(0, 24); for (const a of r.meta.ads) { a.img = await keep(a.poster, `meta-${a.id}.jpg`); delete a.poster; } }
if (r.google?.ads) { r.google.ads = r.google.ads.slice(0, 12); for (const a of r.google.ads) a.img_local = await keep(a.img, `g-${a.id}.jpg`); }
for (const a of r.tiktok) a.img = a.cover_local || '';
r.browser = browser; r.dev_from = devFrom;
const key = lookupKey(r.q, dev);
mkdirSync('data/ads-search', { recursive: true });
writeFileSync(`data/ads-search/${key}.json`, JSON.stringify(r, null, 1));
// every lookup is also kept as an earlier lookup (the page lists them, newest first)
mkdirSync('data/ads-search/history', { recursive: true });
writeFileSync(`data/ads-search/history/${r.at.replace(/[^\d]/g, '').slice(0, 14)}-${key}.json`, JSON.stringify(r));
console.log(`${r.q}${dev ? ` (${dev})` : ''}: Meta ${r.meta ? `${r.meta.ads.length} ads running from ${r.meta.advertisers.join(', ') || 'no matching advertiser'} (${r.meta.total} mention the name)` : '-'}; `
  + `Google ${r.google?.name ? `${r.google.name}, ${r.google.ads_min}–${r.google.ads_max} ads` : 'no advertiser found'}; TikTok top ads ${r.tiktok.length}`
  + `${r.errors.length ? `\n  ${r.errors.join('; ')}` : ''}\n→ data/ads-search/${key}.json (rebuild the dashboard to see it)`);
