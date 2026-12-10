// Google Play (US): top free and top grossing for each game category, then each game's
// installs, rating count and release date from its store page.
// Usage: node mobile/play.mjs [perChart=100] → data/play.json + data/snapshots/play-<date>.json
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import gp from 'google-play-scraper';

const g = gp.default || gp;
const CATS = Object.keys(g.category).filter((c) => c.startsWith('GAME_') && c !== 'GAME');
const CHARTS = { free: g.collection.TOP_FREE, grossing: g.collection.GROSSING };
const NUM = Number(process.argv[2] || 100);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const apps = new Map();
for (const cat of CATS) for (const [chart, coll] of Object.entries(CHARTS)) {
  if (!coll) continue;
  let list = [];
  try { list = await g.list({ collection: coll, category: g.category[cat], num: NUM, country: 'us', lang: 'en' }); }
  catch (e) { console.log(cat, chart, 'failed', e.message); continue; }
  list.forEach((x, i) => {
    const a = apps.get(x.appId) || { id: x.appId, name: x.title, dev: x.developer, url: x.url, ranks: {}, cats: [] };
    a.ranks[`${chart}:${cat}`] = i + 1;
    if (!a.cats.includes(cat)) a.cats.push(cat);
    apps.set(x.appId, a);
  });
  console.log(cat, chart, list.length);
  await sleep(500);
}

// details, cached between runs (installs move slowly; refetch older than 6 days)
const cachePath = 'data/play-details.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const todo = [...apps.keys()].filter((id) => !cache[id] || Date.now() - cache[id].t > 6 * 864e5);
console.log('details to fetch', todo.length);
let done = 0;
async function worker() {
  while (todo.length) {
    const id = todo.pop();
    try {
      const d = await g.app({ appId: id, country: 'us', lang: 'en' });
      cache[id] = { t: Date.now(), installs: d.maxInstalls ?? d.minInstalls, installsLabel: d.installs, ratings: d.ratings, score: d.score,
        released: d.released, genre: d.genre, iap: d.offersIAP, blurb: (d.summary || '').slice(0, 300) };
    } catch (e) { cache[id] = { t: Date.now(), error: e.message }; }
    if (++done % 100 === 0) { console.log('details', done); writeFileSync(cachePath, JSON.stringify(cache)); }
    await sleep(250);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(cachePath, JSON.stringify(cache));

const at = new Date().toISOString();
const out = { at, apps: [...apps.values()].map((a) => ({ ...a, ...cache[a.id], t: undefined })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/play.json', JSON.stringify(out));
writeFileSync(`data/snapshots/play-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.apps.length);
