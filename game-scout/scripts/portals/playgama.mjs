// Playgama: top, trending, fastest-growing and new lists, then each game's plays, likes, rating and
// players in the last 7 days from its info endpoint.
// Usage: node portals/playgama.mjs → data/playgama.json + data/snapshots/playgama-<date>.json (game info cached 6 days)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 GameScout research' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function json(url) {
  for (let i = 0; i < 4; i++) {
    let r; try { r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(20000) }); } catch { await sleep(3000); continue; }
    if (r.ok) return r.json();
    if (r.status === 404) return null;
    await sleep(4000 * (i + 1));
  }
  return null;
}
const LISTS = [['top', 'top_playgama', 4], ['trending', 'trending_now', 3], ['growth', 'top_growth', 2], ['new', 'new', 3]];
const games = new Map();
for (const [list, cat, pages] of LISTS) {
  for (let p = 1; p <= pages; p++) {
    const q = `categoriesIds=${encodeURIComponent(JSON.stringify([cat]))}&pagination=${encodeURIComponent(JSON.stringify({ page: p, pageSize: 60 }))}&platform=desktop&locale=en-US`;
    const j = await json(`https://playgama.com/api/v1/categories/games?${q}`);
    const gs = j?.categories?.[0]?.games || [];
    if (!gs.length) break;
    gs.forEach((g, i) => {
      const e = games.get(g.hru) || { hru: g.hru, name: g.title, main: g.main_category || '', lists: {} };
      e.lists[list] = Math.min(e.lists[list] ?? 9999, (p - 1) * 60 + i + 1);
      games.set(g.hru, e);
    });
    console.log(list, p, games.size);
    await sleep(600);
  }
}

const cachePath = 'data/playgama-details.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
let n = 0;
for (const g of games.values()) {
  if (cache[g.hru] && Date.now() - cache[g.hru].t < 6 * 864e5) continue;
  const j = await json(`https://playgama.com/api/v1/games/info/${encodeURIComponent(g.hru)}?locale=en-US&platform=desktop`);
  const c = j?.counters || {};
  cache[g.hru] = { t: Date.now(), plays: c.gameplays ?? null, likes: c.likes ?? null, dislikes: c.dislikes ?? null,
    rating: j?.game?.rating?.value ?? null, ratings: j?.game?.rating?.count ?? null, players7d: j?.leaderboard?.total_players ?? null,
    tags: j?.game?.tags || [], cats: j?.game?.categories || [], created: j?.game?.createdAt || '', dev: j?.game?.developer?.name || j?.game?.developer || '' };
  if (++n % 25 === 0) { console.log('games', n); writeFileSync(cachePath, JSON.stringify(cache)); }
  await sleep(500);
}
writeFileSync(cachePath, JSON.stringify(cache));
const at = new Date().toISOString();
const out = { at, games: [...games.values()].map((g) => ({ ...g, ...cache[g.hru], t: undefined })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/playgama.json', JSON.stringify(out));
writeFileSync(`data/snapshots/playgama-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.games.length, 'with plays', out.games.filter((g) => g.plays).length);
