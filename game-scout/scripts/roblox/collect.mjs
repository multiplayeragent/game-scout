// Roblox: the games on Roblox's own discovery lists (top playing, trending, up-and-coming…),
// across devices and a few big countries, then each game's details from the public games API.
// Usage: node roblox/collect.mjs  → data/roblox.json + data/snapshots/roblox-<date>.json
import { writeFileSync, mkdirSync } from 'node:fs';

const DEVICES = ['computer', 'phone', 'tablet', 'console'];
const COUNTRIES = ['all', 'us', 'br', 'ph', 'id', 'gb', 'de', 'mx'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function get(url, tries = 10) {
  for (let i = 0; i < tries; i++) {
    const r = await fetch(url, { headers: { 'user-agent': 'Mozilla/5.0 GameScout research' } });
    if (r.ok) return r.json();
    if (r.status === 429 || r.status >= 500) { await sleep(5000 * (i + 1)); continue; }
    throw new Error(`${r.status} ${url}`);
  }
  throw new Error(`gave up ${url}`);
}

const games = new Map(); // universeId → { …, lists: Set }
for (const device of DEVICES) for (const country of COUNTRIES) {
  const j = await get(`https://apis.roblox.com/explore-api/v1/get-sorts?sessionId=gamescout&device=${device}&country=${country}`);
  for (const s of j.sorts || []) {
    if (s.contentType !== 'Games') continue;
    (s.games || []).forEach((g, i) => {
      const e = games.get(g.universeId) || { universeId: g.universeId, rootPlaceId: g.rootPlaceId, name: g.name, up: g.totalUpVotes, down: g.totalDownVotes, lists: {} };
      const key = s.sortId;
      e.lists[key] = Math.min(e.lists[key] ?? 999, i + 1);
      games.set(g.universeId, e);
    });
  }
  await sleep(300);
}
console.log('games on lists', games.size);

const ids = [...games.keys()];
for (let i = 0; i < ids.length; i += 50) {
  const j = await get(`https://games.roblox.com/v1/games?universeIds=${ids.slice(i, i + 50).join(',')}`);
  for (const d of j.data || []) {
    Object.assign(games.get(d.id), {
      creator: d.creator?.name, creatorType: d.creator?.type, playing: d.playing, visits: d.visits, maxPlayers: d.maxPlayers,
      created: d.created, updated: d.updated, genre_l1: d.genre_l1, genre_l2: d.genre_l2, description: (d.description || '').slice(0, 300),
    });
  }
  await sleep(1500);
}
const at = new Date().toISOString();
const out = { at, games: [...games.values()] };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/roblox.json', JSON.stringify(out));
writeFileSync(`data/snapshots/roblox-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.games.length);
