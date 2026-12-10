// Pass 2: details for the hits (games over MIN reviews) from the Steam store API and SteamSpy.
// Usage: node steam/enrich.mjs [minReviews=500] [max=all]  (max: only the most-reviewed games, for quick runs)  → data/steam-details.json (cached; reruns skip done apps)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const MIN = Number(process.argv[2] || 500);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { games } = JSON.parse(readFileSync('data/steam-releases.json', 'utf8'));
const OUT = 'data/steam-details.json';
const cache = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : {};
const MAX = Number(process.argv[3] || Infinity);
const todo = games.filter((g) => g.reviews >= MIN).sort((a, b) => b.reviews - a.reviews).slice(0, MAX).filter((g) => !cache[g.appid]?.store);
console.log('hits', games.filter((g) => g.reviews >= MIN).length, 'to fetch', todo.length);

async function get(url, tries = 6) {
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 game-research' } });
      if (r.status === 429 || r.status === 403) { await sleep(60000); continue; }
      if (r.ok) return await r.json();
    } catch {}
    await sleep(3000 * (i + 1));
  }
  return null;
}

async function store(id) {
  const j = await get(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`);
  const d = j?.[id]?.data;
  if (!d) return { missing: true };
  return {
    type: d.type,
    short: d.short_description,
    devs: d.developers || [],
    pubs: d.publishers || [],
    genres: (d.genres || []).map((x) => x.description),
    cats: (d.categories || []).map((x) => x.description),
    img: d.header_image,
    initial: d.price_overview ? d.price_overview.initial / 100 : (d.is_free ? 0 : null),
    free: !!d.is_free,
  };
}
async function spy(id) {
  const d = await get(`https://steamspy.com/api.php?request=appdetails&appid=${id}`, 3);
  if (!d) return null;
  return { owners: d.owners, median: d.median_forever, avg2w: d.average_2weeks, ccu: d.ccu, tags: Object.keys(d.tags || {}).slice(0, 12) };
}

const save = () => writeFileSync(OUT, JSON.stringify(cache));
// two lanes: the store API (~1 per 1.5 s) and SteamSpy (1 per s)
const lane1 = (async () => { let n = 0; for (const g of todo) { (cache[g.appid] ||= {}).store = await store(g.appid); if (++n % 25 === 0) { save(); console.log('store', n); } await sleep(1500); } })();
const lane2 = (async () => { for (const g of todo) { if (cache[g.appid]?.spy) continue; const s = await spy(g.appid); (cache[g.appid] ||= {}).spy = s; await sleep(1100); } })();
await Promise.all([lane1, lane2]);
save();
console.log('done', Object.keys(cache).length);
