// 90 days of daily players for the biggest Roblox games on the lists, from RoWatcher
// (free, no key, about 60 calls a minute; CC BY 4.0: credit "RoWatcher (rowatcher.com)").
// Usage: node roblox/history.mjs [count=400] → data/roblox-history.json (cached per game per day)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const N = Number(process.argv[2] || 400);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const { games } = JSON.parse(readFileSync('data/roblox.json', 'utf8'));
const path = 'data/roblox-history.json';
const hist = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
const today = new Date().toISOString().slice(0, 10);
const top = games.filter((g) => g.playing).sort((a, b) => b.playing - a.playing).slice(0, N);
let calls = 0;
for (const g of top) {
  if (hist[g.universeId]?.fetched === today) continue;
  const r = await fetch(`https://rowatcher.com/api/v1/games/${g.universeId}/history.csv?days=90`, { headers: { 'user-agent': 'GameScout research (credits RoWatcher)' } });
  calls++;
  if (r.status === 429) { const w = Number(r.headers.get('retry-after') || 60); if (w > 3600) { console.log('daily limit reached after', calls); break; } await sleep((w + 1) * 1000); top.push(g); continue; }
  if (!r.ok) { hist[g.universeId] = { fetched: today, error: r.status }; continue; }
  const rows = (await r.text()).trim().split('\n').slice(1).map((l) => { const [date, avg, min, max] = l.split(','); return [date, +avg, +min, +max]; });
  hist[g.universeId] = { fetched: today, rows };
  if (calls % 50 === 0) { console.log('history', calls); writeFileSync(path, JSON.stringify(hist)); }
  await sleep(1100);
}
writeFileSync(path, JSON.stringify(hist));
console.log('calls', calls, 'games with history', Object.values(hist).filter((h) => h.rows?.length).length);
