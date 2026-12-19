// One game's ads, for the dashboard's ad lookup: its Meta ads running now, its developer's Google ads, and its ads on
// TikTok's top ads lists from the last ads/collect.mjs (data/ads.json).
// Usage (from the workspace): node "$S/ads/lookup.mjs" "<game>" [--dev "<developer>"]
//   → data/ads-search/<key>.json, pictures in out/img/ads/. dashboard/build.mjs embeds every saved lookup.
// Meta needs Playwright (optional, see ads/lib.mjs); without it the lookup has Google and TikTok only.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { adsFor, closeBrowser, hasBrowser, keep, lookupKey, BROWSER_HINT } from './lib.mjs';

const args = process.argv.slice(2);
const di = args.indexOf('--dev');
const dev = di >= 0 ? (args[di + 1] || '').trim() : '';
const name = args.filter((a, i) => !a.startsWith('--') && i !== di + 1).join(' ').trim();
if (!name) { console.error('usage: lookup.mjs "<game>" [--dev "<developer>"]'); process.exit(1); }

const browser = await hasBrowser();
if (!browser) console.log(`No headless browser: Google and TikTok only. ${BROWSER_HINT}`);
const tiktokAds = existsSync('data/ads.json') ? JSON.parse(readFileSync('data/ads.json', 'utf8')).tiktok || [] : [];
const r = await adsFor({ name, dev }, { tiktokAds, browser });
await closeBrowser();

// the pictures the page shows, saved (Meta's and TikTok's links expire; Google's last, but are kept too)
if (r.meta) { r.meta.ads = r.meta.ads.slice(0, 24); for (const a of r.meta.ads) { a.img = await keep(a.poster, `meta-${a.id}.jpg`); delete a.poster; } }
if (r.google?.ads) { r.google.ads = r.google.ads.slice(0, 12); for (const a of r.google.ads) a.img_local = await keep(a.img, `g-${a.id}.jpg`); }
for (const a of r.tiktok) a.img = a.cover_local || '';
r.browser = browser;
const key = lookupKey(r.q, dev);
mkdirSync('data/ads-search', { recursive: true });
writeFileSync(`data/ads-search/${key}.json`, JSON.stringify(r, null, 1));
console.log(`${r.q}${dev ? ` (${dev})` : ''}: Meta ${r.meta ? `${r.meta.ads.length} ads running from ${r.meta.advertisers.join(', ') || 'no matching advertiser'} (${r.meta.total} mention the name)` : '-'}; `
  + `Google ${r.google?.name ? `${r.google.name}, ${r.google.ads_min}–${r.google.ads_max} ads` : 'no advertiser found'}; TikTok top ads ${r.tiktok.length}`
  + `${r.errors.length ? `\n  ${r.errors.join('; ')}` : ''}\n→ data/ads-search/${key}.json (rebuild the dashboard to see it)`);
