// App Store (US): top free, top paid and top grossing for every game category and for all games,
// the all-games free and grossing charts in 9 more countries, then each game's details from the
// public lookup API, and what the top-grossing games sell from their store pages.
// Usage: node mobile/apple.mjs → data/apple.json + data/snapshots/apple-<date>.json
//   ranks keys are "<chart>:<genre id>"; 6014 is all games. intl = { country: { free, grossing } }.
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

const CATS = [6014, ...Array.from({ length: 19 }, (_, i) => 7001 + i)]; // 6014 all games, 7001–7019 game categories
const CHARTS = { free: 'topfreeapplications', paid: 'toppaidapplications', grossing: 'topgrossingapplications' };
const COUNTRIES = ['gb', 'ca', 'au', 'de', 'fr', 'jp', 'kr', 'br', 'in'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, text) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 GameScout research' } }).catch(() => null);
    if (r?.ok) return text ? r.text() : r.json();
    if (r?.status === 404) return null;
    await sleep(3000 * (i + 1));
  }
  throw new Error('gave up ' + url);
}
const feed = (country, path, cat) => get(`https://itunes.apple.com/${country}/rss/${path}/limit=100/genre=${cat}/json`);

const apps = new Map(), catNames = {};
for (const cat of CATS) for (const [chart, path] of Object.entries(CHARTS)) {
  const j = await feed('us', path, cat);
  // a category Apple no longer has (7010 Kids) answers with the chart of all apps, so skip any feed not titled "… in <category>"
  const entries = cat === 6014 || / in /.test(j?.feed?.title?.label || '') ? j?.feed?.entry || [] : [];
  if (cat !== 6014) catNames[cat] ||= (j?.feed?.title?.label || '').replace(/^iTunes Store:\s*/, '').replace(/^Top (Free|Paid|Grossing) /, '').replace(/ Apps?$/, '').replace(/^(iPhone |Applications in )/, '');
  entries.forEach((e, i) => {
    const id = e.id.attributes['im:id'];
    const a = apps.get(id) || { id, name: e['im:name'].label, dev: e['im:artist']?.label, ranks: {}, cats: new Set() };
    a.ranks[`${chart}:${cat}`] = i + 1;
    if (cat !== 6014) a.cats.add(cat);
    apps.set(id, a);
  });
  console.log(cat, chart, entries.length, catNames[cat] || 'all games');
  await sleep(400);
}

// the same games in other countries' all-games charts
for (const c of COUNTRIES) for (const chart of ['free', 'grossing']) {
  const j = await feed(c, CHARTS[chart], 6014).catch(() => null);
  const entries = j?.feed?.entry || [];
  entries.forEach((e, i) => { const a = apps.get(e.id.attributes['im:id']); if (a) ((a.intl ||= {})[c] ||= {})[chart] = i + 1; });
  console.log(c, chart, entries.length);
  await sleep(400);
}

const MP = /multiplayer|multi-player|\bpvp\b|\bpve\b|co-?op\b|play (online )?with (your )?friends|online (battles?|matches|players|opponents)|real-?time (battles?|matches|pvp|multiplayer)|battle royale|\bclans?\b|\bguilds?\b|alliances?|1v1|\b\dv\d\b|versus|team up|players (from )?around the world|play against/i;
const ids = [...apps.keys()];
for (let i = 0; i < ids.length; i += 150) {
  const j = await get(`https://itunes.apple.com/lookup?country=us&id=${ids.slice(i, i + 150).join(',')}`);
  for (const d of j?.results || []) {
    const desc = d.description || '';
    Object.assign(apps.get(String(d.trackId)), {
      genre: d.primaryGenreName, genres: d.genres, released: d.releaseDate, updated: d.currentVersionReleaseDate, version: d.version,
      ratings: d.userRatingCount, rating: d.averageUserRating, ratingsNow: d.userRatingCountForCurrentVersion, ratingNow: d.averageUserRatingForCurrentVersion,
      price: d.price, ageRating: d.contentAdvisoryRating, sizeMb: d.fileSizeBytes ? Math.round(Number(d.fileSizeBytes) / 1048576) : null,
      langs: (d.languageCodesISO2A || []).length, gameCenter: !!d.isGameCenterEnabled, ipad: (d.ipadScreenshotUrls || []).length > 0,
      seller: d.sellerName, icon: d.artworkUrl100, url: d.trackViewUrl?.split('?')[0], mp: MP.test(desc),
      blurb: desc.replace(/\s+/g, ' ').slice(0, 300), notes: (d.releaseNotes || '').replace(/\s+/g, ' ').slice(0, 200),
    });
  }
  await sleep(1000);
}

// what the top-grossing games sell (the store page lists up to 10 in-app purchases), cached 6 days
const cachePath = 'data/apple-pages.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
const sellers = [...apps.values()].filter((a) => a.ranks['grossing:6014'] || Object.entries(a.ranks).some(([k, r]) => k.startsWith('grossing:') && r <= 10)).map((a) => a.id);
const todo = sellers.filter((id) => !cache[id] || Date.now() - cache[id].t > 6 * 864e5);
console.log('store pages to read', todo.length, 'of', sellers.length);
for (const id of todo) {
  try {
    const page = await get(`https://apps.apple.com/us/app/id${id}`, true);
    const at = page ? page.indexOf('"title":"In-App Purchases"') : -1;
    const iap = [];
    if (at >= 0) for (const m of page.slice(at, at + 4000).matchAll(/"leadingText":"((?:[^"\\]|\\.)*)","trailingText":"([^"]*)"/g)) iap.push([JSON.parse(`"${m[1]}"`), m[2]]);
    cache[id] = { t: Date.now(), iap };
  } catch (e) { cache[id] = { t: Date.now(), iap: [], error: e.message }; }
  await sleep(600);
}
writeFileSync(cachePath, JSON.stringify(cache));
for (const id of sellers) if (cache[id]?.iap?.length) apps.get(id).iap = cache[id].iap;

const at = new Date().toISOString();
const out = { at, catNames, countries: COUNTRIES, apps: [...apps.values()].map((a) => ({ ...a, cats: [...a.cats] })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/apple.json', JSON.stringify(out));
writeFileSync(`data/snapshots/apple-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.apps.length);
