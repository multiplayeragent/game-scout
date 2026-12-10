// App Store (US): top free and top grossing for each game category, from Apple's free chart feeds,
// then each game's release date and rating count from the public lookup API.
// Usage: node mobile/apple.mjs → data/apple.json + data/snapshots/apple-<date>.json
import { writeFileSync, mkdirSync } from 'node:fs';

const CATS = Array.from({ length: 19 }, (_, i) => 7001 + i); // 7001–7019: Games subcategories
const CHARTS = { free: 'topfreeapplications', grossing: 'topgrossingapplications' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 GameScout research' } });
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    await sleep(3000 * (i + 1));
  }
  throw new Error('gave up ' + url);
}

const apps = new Map();
for (const cat of CATS) for (const [chart, path] of Object.entries(CHARTS)) {
  const j = await get(`https://itunes.apple.com/us/rss/${path}/limit=100/genre=${cat}/json`);
  const entries = j?.feed?.entry || [];
  const catName = (j?.feed?.title?.label || '').replace(/^iTunes Store:\s*/, '').replace(/^Top (Free|Grossing) /, '').replace(/ Apps?$/, '').replace(/^iPhone /, '');
  entries.forEach((e, i) => {
    const id = e.id.attributes['im:id'];
    const a = apps.get(id) || { id, name: e['im:name'].label, dev: e['im:artist']?.label, ranks: {} };
    a.ranks[`${chart}:${cat}`] = i + 1;
    (a.cats ||= new Set()).add(cat);
    apps.set(id, a);
  });
  console.log(cat, chart, entries.length, catName);
  await sleep(400);
}
const ids = [...apps.keys()];
for (let i = 0; i < ids.length; i += 150) {
  const j = await get(`https://itunes.apple.com/lookup?country=us&id=${ids.slice(i, i + 150).join(',')}`);
  for (const d of j?.results || []) {
    Object.assign(apps.get(String(d.trackId)), {
      genre: d.primaryGenreName, genres: d.genres, released: d.releaseDate, ratings: d.userRatingCount, rating: d.averageUserRating,
      price: d.price, url: d.trackViewUrl?.split('?')[0], blurb: (d.description || '').slice(0, 300),
    });
  }
  await sleep(1000);
}
const at = new Date().toISOString();
const out = { at, apps: [...apps.values()].map((a) => ({ ...a, cats: [...a.cats] })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/apple.json', JSON.stringify(out));
writeFileSync(`data/snapshots/apple-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.apps.length);
