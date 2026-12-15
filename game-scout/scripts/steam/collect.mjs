// Pass 1: every game released on Steam in the last N days, from the store search
// (newest first). Keeps appid, name, release date, price, review count, tag ids.
// Usage: node steam/collect.mjs [days=365]  → data/steam-releases.json
import { writeFileSync, mkdirSync, existsSync, readFileSync, statSync } from 'node:fs';

const DAYS = Number(process.argv[2] || 365);
const cutoff = Date.now() - DAYS * 864e5;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dec = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function page(start) {
  const url = `https://store.steampowered.com/search/results/?sort_by=Released_DESC&category1=998&infinite=1&start=${start}&count=100&cc=us&l=english`;
  for (let i = 0; i < 12; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 game-research' } });
      if (r.ok) return (await r.json()).results_html || '';
      console.log('status', r.status, 'at', start);
    } catch (e) { console.log('err', e.message, 'at', start); }
    await sleep(Math.min(120000, 15000 * (i + 1)));
  }
  throw new Error('page failed ' + start);
}

function parse(html) {
  return html.split('<a href="https://store.steampowered.com/app/').slice(1).map((row) => {
    const g = (re) => (row.match(re) || [])[1];
    const appid = Number(g(/data-ds-appid="(\d+)"/));
    const tags = JSON.parse(g(/data-ds-tagids="(\[[^"]*\])"/) || '[]');
    const name = dec(g(/<span class="title">([^<]*)<\/span>/) || '');
    const rel = (g(/search_released[^>]*>\s*([^<]*?)\s*<\/div>/) || '').trim();
    const tip = dec(g(/data-tooltip-html="([^"]*)"/) || '');
    const reviews = Number((tip.match(/of the ([\d,]+) user reviews/) || [])[1]?.replace(/,/g, '') || 0);
    const pct = Number((tip.match(/(\d+)% of the/) || [])[1] || 0);
    const price = Number(g(/data-price-final="(\d+)"/) || 0) / 100;
    return { appid, name, released: rel, ts: Date.parse(rel) || null, reviews, pct, price, tags };
  }).filter((x) => x.appid);
}

// resume from a partial run
mkdirSync('data', { recursive: true });
const PART = 'data/steam-releases.partial.json';
// a partial file from a run that stopped more than a day ago would resume an old list: start over
const fresh = existsSync(PART) && Date.now() - statSync(PART).mtimeMs < 864e5;
const prev = fresh ? JSON.parse(readFileSync(PART, 'utf8')) : { next: 0, out: [] };
const out = prev.out;
const seen = new Set(out.map((x) => x.appid));
let oldRun = 0;
for (let start = prev.next; ; start += 100) {
  const rows = parse(await page(start));
  if (!rows.length) break;
  for (const x of rows) {
    if (seen.has(x.appid)) continue;
    seen.add(x.appid);
    if (x.ts && x.ts > Date.now() + 864e5) continue; // future dates
    if (x.ts && x.ts < cutoff) oldRun++; else { oldRun = 0; out.push(x); }
  }
  if (oldRun > 300) break; // well past the window
  if (start % 2000 === 0) console.log(start, out.length, rows.at(-1).released);
  if (start % 1000 === 0) writeFileSync(PART, JSON.stringify({ next: start + 100, out }));
  await sleep(1200);
}
// Steam's tag names (the search results carry tag ids only)
const tr = await fetch('https://store.steampowered.com/tagdata/populartags/english', { headers: { 'user-agent': 'Mozilla/5.0 game-research' } });
if (tr.ok) writeFileSync('data/steam-tags.json', JSON.stringify(await tr.json()));
else if (!existsSync('data/steam-tags.json')) throw new Error('Steam tag list failed: ' + tr.status);
writeFileSync('data/steam-releases.json', JSON.stringify({ at: new Date().toISOString(), days: DAYS, games: out }));
try { (await import('node:fs')).unlinkSync(PART); } catch {}
console.log('games', out.length, 'with ≥500 reviews', out.filter((x) => x.reviews >= 500).length);
