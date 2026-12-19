// Google Play (US): top free, top paid and top grossing for every game category and for all games,
// the all-games free and grossing charts in 9 more countries, then each game's installs, ratings,
// release and update dates, price, in-app purchases and ads from its store page.
// Usage: node mobile/play.mjs [perChart=100] → data/play.json + data/snapshots/play-<date>.json
//   ranks keys are "<chart>:<category>"; GAME is all games. intl = { country: { free, grossing } }.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import gp from 'google-play-scraper';

const g = gp.default || gp;
const NUM = Number(process.argv[2] || 100);
const CATS = ['GAME', ...Object.keys(g.category).filter((c) => c.startsWith('GAME_'))];
const CHARTS = { free: g.collection.TOP_FREE, paid: g.collection.TOP_PAID, grossing: g.collection.GROSSING };
const COUNTRIES = ['gb', 'ca', 'au', 'de', 'fr', 'jp', 'kr', 'br', 'in'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const chartList = async (coll, cat, country, num) => {
  for (let i = 0; i < 3; i++) {
    try { return await g.list({ collection: coll, category: g.category[cat], num, country, lang: 'en' }); }
    catch (e) { if (i === 2) throw e; await sleep(3000 * (i + 1)); }
  }
};

const apps = new Map();
for (const cat of CATS) for (const [chart, coll] of Object.entries(CHARTS)) {
  let list = [];
  try { list = await chartList(coll, cat, 'us', cat === 'GAME' ? 200 : NUM); }
  catch (e) { console.log(cat, chart, 'failed', e.message); continue; }
  list.forEach((x, i) => {
    const a = apps.get(x.appId) || { id: x.appId, name: x.title, dev: x.developer, url: x.url, ranks: {}, cats: [] };
    a.ranks[`${chart}:${cat}`] = i + 1;
    if (cat !== 'GAME' && !a.cats.includes(cat)) a.cats.push(cat);
    apps.set(x.appId, a);
  });
  console.log(cat, chart, list.length);
  await sleep(500);
}

// the same games in other countries' all-games charts
for (const c of COUNTRIES) for (const chart of ['free', 'grossing']) {
  let list = [];
  try { list = await chartList(CHARTS[chart], 'GAME', c, 200); } catch (e) { console.log(c, chart, 'failed', e.message); continue; }
  list.forEach((x, i) => { const a = apps.get(x.appId); if (a) ((a.intl ||= {})[c] ||= {})[chart] = i + 1; });
  console.log(c, chart, list.length);
  await sleep(500);
}

// details, cached between runs (installs move slowly; refetch older than 6 days, or read by an older version of this script)
const V = 2;
const MP = /multiplayer|multi-player|\bpvp\b|\bpve\b|co-?op\b|play (online )?with (your )?friends|online (battles?|matches|players|opponents)|real-?time (battles?|matches|pvp|multiplayer)|battle royale|\bclans?\b|\bguilds?\b|alliances?|1v1|\b\dv\d\b|versus|team up|players (from )?around the world|play against/i;
const cachePath = 'data/play-details.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const todo = [...apps.keys()].filter((id) => !cache[id] || cache[id].v !== V || Date.now() - cache[id].t > 6 * 864e5);
console.log('details to fetch', todo.length);
let done = 0;
async function worker() {
  while (todo.length) {
    const id = todo.pop();
    try {
      const d = await g.app({ appId: id, country: 'us', lang: 'en' });
      const desc = `${d.summary || ''} ${d.description || ''}`;
      const h = d.histogram || {}, hn = Object.values(h).reduce((s, x) => s + (x || 0), 0);
      cache[id] = { v: V, t: Date.now(), installs: d.maxInstalls ?? d.minInstalls, installsLabel: d.installs, ratings: d.ratings, reviews: d.reviews, score: d.score,
        oneStarPct: hn ? Math.round(100 * (h['1'] || 0) / hn) : null, released: d.released, updated: d.updated, version: d.version, genre: d.genre, genreId: d.genreId,
        price: d.price, iap: d.offersIAP, iapRange: d.IAPRange || '', ads: !!(d.adSupported || d.containsAds), ageRating: d.contentRating,
        video: !!d.video, playPass: !!d.isAvailableInPlayPass, earlyAccess: !!d.earlyAccessEnabled, icon: d.icon, mp: MP.test(desc),
        blurb: (d.summary || '').slice(0, 300), notes: (d.recentChanges || '').replace(/<br>/g, ' ').replace(/\s+/g, ' ').slice(0, 200) };
    } catch (e) { cache[id] = { v: V, t: Date.now(), error: e.message }; }
    if (++done % 100 === 0) { console.log('details', done); writeFileSync(cachePath, JSON.stringify(cache)); }
    await sleep(250);
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
writeFileSync(cachePath, JSON.stringify(cache));

const at = new Date().toISOString();
const out = { at, countries: COUNTRIES, apps: [...apps.values()].map((a) => ({ ...a, ...cache[a.id], t: undefined, v: undefined })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/play.json', JSON.stringify(out));
writeFileSync(`data/snapshots/play-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.apps.length);
