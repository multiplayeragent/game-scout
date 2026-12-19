// "Has this game been made?": questions about a game or an idea, kept with their answers and follow-ups
// in data/asks.json, which the dashboard shows as a list of dropdowns. Run from the workspace folder.
//
//   node <skill>/scripts/ask.mjs "<question>" [--parent <id>] [--no-search] [--video <link or file>]…
//       --video (up to 5): reference videos; watch each with scripts/watch.mjs before searching.
//       --no-search ("Just make it"): saves the idea without searching, to prototype it at once.
//       Saves the question (a follow-up when --parent is given), searches this workspace's data (Steam releases,
//       the Roblox lists, the web portals) and prints the matches as JSON, with the question's id and turn number.
//   node <skill>/scripts/ask.mjs --answer <id> <turn> <answer.json>
//       Saves Claude's web-search answer for that turn: { "title": "2–4 word working title", "verdict": "made" | "similar" | "not found",
//       "crowded": "open" | "crowded" | "saturated", "summary": "…", "market": "strong" | "maybe" | "weak", "market_why": "…", "streamer": { "parts": { "watch", "moments", "chat", "fresh", "demand" }, "why" }, "games": [{ "name", "platform", "url", "note" }] }
//   node <skill>/scripts/ask.mjs --research <id>
//       Searches this workspace's data for a question saved with --no-search and marks it waiting for the web search.
//   node <skill>/scripts/ask.mjs --remove <id>
// Then rebuild the dashboard (dashboard/build.mjs) so the page shows it.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { cleanStreamer } from './shared/streamer.mjs';

const FILE = 'data/asks.json';
const load = () => (existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : []);
const save = (a) => { mkdirSync('data', { recursive: true }); writeFileSync(FILE, JSON.stringify(a, null, 1)); };

function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}
const csv = (f) => (existsSync(f) ? parseCsv(readFileSync(f, 'utf8')) : []);
const json = (f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : null);
const STOP = new Set('a an the and or of to in on for with game games like where you your is it that this has been made any there one who about can do does make co op coop multiplayer online player players version other others from them their get gets where what which into out'.split(' '));
const toks = (s) => String(s || '').toLowerCase().replace(/[’']/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter((t) => t.length > 1 && !STOP.has(t));
const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n));

function corpus() {
  const items = [];
  const tagName = Object.fromEntries((json('data/steam-tags.json') || []).map((t) => [t.tagid, t.name]));
  const hits = new Map(csv('out/hits.csv').map((h) => [Number(h.appid), h]));
  const thumbs = json('data/thumbs.json') || {};
  for (const g of json('data/steam-releases.json')?.games || []) {
    const h = hits.get(g.appid), tags = (g.tags || []).slice(0, 8).map((t) => tagName[t]).filter(Boolean);
    items.push({ name: g.name, platform: 'Steam', url: `https://store.steampowered.com/app/${g.appid}`,
      img: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${g.appid}/header.jpg`,
      text: `${tags.join(' ')} ${h?.blurb || ''}`, weight: Math.log10(2 + (g.reviews || 0)),
      detail: [`${k(g.reviews || 0)} reviews`, g.released, tags.slice(0, 3).join(', ')].filter(Boolean) });
  }
  for (const g of json('data/roblox.json')?.games || []) {
    items.push({ name: g.name.replace(/\[[^\]]*\]/g, '').trim(), platform: 'Roblox', url: `https://www.roblox.com/games/${g.rootPlaceId}`,
      img: thumbs['rbx:' + g.rootPlaceId] || '',
      text: `${g.genre_l1 || ''} ${g.genre_l2 || ''} ${String(g.description || '').slice(0, 600)}`, weight: Math.log10(2 + (g.playing || 0)),
      detail: [`${k(g.playing || 0)} playing now`, `${k(g.visits || 0)} visits`, [g.genre_l1, g.genre_l2].filter(Boolean).join(' / ')] });
  }
  for (const g of csv('out/web.csv')) {
    items.push({ name: g.name, platform: g.site, url: g.url, img: '', text: `${g.genre} ${g.group}`, weight: Math.log10(2 + Number(g.plays || 0)) / 2,
      detail: [g.plays ? `${k(Number(g.plays))} plays` : '', g.rating, g.genre].filter(Boolean) });
  }
  for (const it of items) { it.nt = new Set(toks(it.name)); it.tt = new Set(toks(it.text)); it.nl = it.name.toLowerCase(); }
  return items;
}
export function searchLocal(q, n = 12) {
  const qt = toks(q); if (!qt.length) return [];
  const ql = q.toLowerCase().trim(), scored = [];
  for (const it of corpus()) {
    let s = 0, inName = 0, inText = 0;
    if (ql.length > 3 && it.nl.includes(ql)) s += 10;
    for (const t of qt) { if (it.nt.has(t)) inName++; else if (it.tt.has(t)) inText++; }
    if (inName + inText < Math.min(2, qt.length)) continue;
    scored.push([s + 3 * inName + inText + it.weight / 3, it]);
  }
  scored.sort((a, b) => b[0] - a[0]);
  const seen = new Set();
  return scored.filter(([, it]) => !seen.has(it.url) && seen.add(it.url)).slice(0, n)
    .map(([, it]) => ({ name: it.name, platform: it.platform, url: it.url, img: it.img, detail: it.detail }));
}

const args = process.argv.slice(2);
const flag = (f) => { const i = args.indexOf(f); return i >= 0 ? args.splice(i, 2)[1] : null; };
const asks = load(), at = new Date().toISOString();
if (args[0] === '--research') {
  const a = asks.find((x) => x.id === args[1]); if (!a) { console.error('no question', args[1]); process.exit(1); }
  a.local = searchLocal(a.q); a.answer = { status: 'pending' }; save(asks);
  console.log(JSON.stringify({ id: a.id, turn: 0, q: a.q, local: a.local }, null, 1));
} else if (args[0] === '--remove') { save(asks.filter((a) => a.id !== args[1])); console.log('removed', args[1]); }
else if (args[0] === '--answer') {
  const [, id, turn, file] = args;
  const a = asks.find((x) => x.id === id); if (!a) { console.error('no question', id); process.exit(1); }
  const t = Number(turn) === 0 ? a : a.follow?.[Number(turn) - 1]; if (!t) { console.error('no turn', turn); process.exit(1); }
  const j = JSON.parse(readFileSync(file, 'utf8'));
  const games = (Array.isArray(j.games) ? j.games : []).filter((g) => /^https:\/\//.test(g.url || '')).slice(0, 8)
    .map((g) => ({ name: String(g.name || '').slice(0, 120), platform: String(g.platform || '').slice(0, 40), url: g.url, note: String(g.note || '').slice(0, 300) }));
  t.answer = { status: 'done', title: String(j.title || '').slice(0, 60), verdict: String(j.verdict || ''), crowded: String(j.crowded || ''), summary: String(j.summary || '').slice(0, 1500), market: ['strong', 'maybe', 'weak'].includes(j.market) ? j.market : '', market_why: String(j.market_why || '').slice(0, 1500), streamer: cleanStreamer(j.streamer) ? { parts: cleanStreamer(j.streamer).parts, why: cleanStreamer(j.streamer).why } : undefined, games, at };
  save(asks); console.log('saved answer for', id, 'turn', turn);
} else {
  const videos = []; for (let v; (v = flag('--video')); ) videos.push(v);
  const noSearch = args.includes('--no-search'); if (noSearch) args.splice(args.indexOf('--no-search'), 1);
  const parent = flag('--parent'), q = args.join(' ').trim().slice(0, 2000);
  if (q.length < 2) { console.error('usage: ask.mjs "<question>" [--parent <id>]'); process.exit(1); }
  if (parent) {
    const a = asks.find((x) => x.id === parent); if (!a) { console.error('no question', parent); process.exit(1); }
    const plat = /\broblox\b/i.test(q) ? 'Roblox' : /\bsteam\b/i.test(q) ? 'Steam' : null;
    const local = searchLocal(`${a.q} ${q.replace(/\b(roblox|steam)\b/gi, '')}`, 60).filter((g) => !plat || g.platform === plat).slice(0, 12);
    (a.follow ||= []).push({ q, at, local, answer: { status: 'pending' } });
    save(asks);
    console.log(JSON.stringify({ id: a.id, turn: a.follow.length, thread: [a, ...a.follow.slice(0, -1)].map((t) => ({ q: t.q, summary: t.answer?.summary })), local }, null, 1));
  } else {
    const a = { id: randomUUID().slice(0, 8), q, at, ...(videos.length ? { videos: videos.slice(0, 5) } : {}), local: noSearch ? [] : searchLocal(q), answer: { status: noSearch ? 'none' : 'pending' }, follow: [] };
    asks.unshift(a); save(asks);
    console.log(JSON.stringify({ id: a.id, turn: 0, local: a.local }, null, 1));
  }
}
