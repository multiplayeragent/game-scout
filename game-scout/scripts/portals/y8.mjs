// Y8: popular (all-time), new and multiplayer lists, then each game's plays, rating, rating count,
// likes and genre from its page (JSON-LD + the like button).
// Usage: node portals/y8.mjs → data/y8.json + data/snapshots/y8-<date>.json (game pages cached 6 days)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 GameScout research' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function html(url) {
  for (let i = 0; i < 4; i++) {
    let r; try { r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) }); } catch (e) { console.log('timeout', url); await sleep(3000); continue; }
    if (r.ok) return r.text();
    if (r.status === 404) return null;
    await sleep(4000 * (i + 1));
  }
  return null;
}
// pass 'quick' to read about half the pages
const QUICK = process.argv[2] === 'quick';
const LISTS = [['popular', 'popular/games', QUICK ? 2 : 3], ['new', 'new/games', QUICK ? 3 : 6], ['multiplayer', 'games/tags/multiplayer', QUICK ? 1 : 3], ['multiplayer-popular', 'games/tags/multiplayer?sort=popular', QUICK ? 1 : 2]];
const games = new Map();
for (const [list, path, pages] of LISTS) {
  for (let p = 1; p <= pages; p++) {
    const h = await html(`https://www.y8.com/${path}${path.includes('?') ? '&' : '?'}page=${p}`);
    if (!h) break;
    const re = /data-item-id="(\d+)" data-label-ids="([^"]*)"[\s\S]*?href="https:\/\/www\.y8\.com\/games\/([^"]+)"[\s\S]*?class="item__title[^"]*">([^<]*)</g;
    let m, i = 0;
    while ((m = re.exec(h))) {
      const [, id, labels, slug, title] = m;
      const e = games.get(slug) || { id, slug, name: title.trim(), labels: labels.split(','), lists: {} };
      e.lists[list] = Math.min(e.lists[list] ?? 9999, (p - 1) * 72 + ++i);
      games.set(slug, e);
    }
    console.log(list, p, games.size);
    await sleep(800);
  }
}

const cachePath = 'data/y8-details.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
let n = 0;
for (const g of games.values()) {
  if (cache[g.slug] && Date.now() - cache[g.slug].t < 6 * 864e5) continue;
  const h = await html(`https://www.y8.com/games/${g.slug}`);
  const num = (re) => { const m = h && h.match(re); return m ? Number(m[1]) : null; };
  cache[g.slug] = { t: Date.now(), plays: num(/"userInteractionCount":(\d+)/), rating: num(/"ratingValue":([\d.]+)/), ratings: num(/"ratingCount":(\d+)/),
    genre: h?.match(/"genre":"([^"]*)"/)?.[1]?.replace(/\\u0026/g, '&') || '', likes: num(/>\s*(\d+)\s*<\/span>\s*(?:<[^>]+>\s*)*Like/) };
  if (++n % 25 === 0) { console.log('pages', n); writeFileSync(cachePath, JSON.stringify(cache)); }
  await sleep(700);
}
writeFileSync(cachePath, JSON.stringify(cache));
const at = new Date().toISOString();
const out = { at, games: [...games.values()].map((g) => ({ ...g, ...cache[g.slug], t: undefined })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/y8.json', JSON.stringify(out));
writeFileSync(`data/snapshots/y8-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.games.length, 'with plays', out.games.filter((g) => g.plays).length);
