// Top 10 to prototype, by the numbers: a fixed formula over this run's data, no judgment.
// Steam: every breakout (500+ reviews) released in the last 12 months. Roblox: every game on the discovery lists.
// Each candidate gets four parts, each a percentile (0–100) among that platform's candidates:
//   demand    Steam: reviews per day since release.  Roblox: players now.
//   momentum  Steam: how recent (younger is better).  Roblox: 30-day player change, or age when there is no history.
//   room      100 minus the crowding percentile: how many similar games there are, and how many came out in the last 90 days.
//   odds      Steam: the share of similar games that broke out.  Roblox: the share of similar games with 1,000+ players.
// Score = 30% demand + 20% momentum + 30% room + 20% odds. Verdict from room: open (60+), crowded (30–59), saturated (<30).
// Similar games: Steam = released in the last 12 months and sharing 3+ of the candidate's 5 defining tags (its first
// five tags that are not among the 25 most common); Roblox = same genre and sharing a title pattern ("Steal a …",
// "Grow a …") or 2+ title words that are not filler. The top 10 keeps one game per group of similar games.
// Writes out/top_steam.csv and out/top_roblox.csv.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { addThumbs } from '../shared/mentions.mjs';

const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
const DAY = 86400000;
const now = Date.now();
const pctRank = (vals) => { const s = [...vals].sort((a, b) => a - b); return (v) => (s.length < 2 ? 50 : Math.round((100 * s.filter((x) => x < v).length) / (s.length - 1))); };
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const write = (f, rows, cols) => writeFileSync(f, [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');
const k = (n) => (n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(Math.round(n)));
const verdict = (room) => (room >= 60 ? 'open' : room >= 30 ? 'crowded' : 'saturated');
const COLS = ['list', 'rank', 'name', 'url', 'img', 'score', 'verdict', 'demand', 'momentum', 'room', 'odds', 'similar', 'clones', 'similar_90d', 'similar_hits', 'similar_examples', 'facts', 'why'];

// ---------------- Steam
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
// odds shrunk toward the platform's base rate, so 1 hit out of 2 similar games doesn't read as 50%
const shrink = (hits, n, base, k = 20) => (hits + base * k) / (n + k);
function steam() {
  if (!existsSync('data/steam-releases.json') || !existsSync('data/steam-tags.json') || !existsSync('out/hits.csv')) return null;
  const tagName = Object.fromEntries(read('data/steam-tags.json').map((t) => [t.tagid, t.name]));
  const R = read('data/steam-releases.json'), win = R.days || 365;
  const rel = R.games.filter((g) => g.tags?.length && g.ts);
  const freq = {};
  for (const g of rel) for (const t of g.tags) freq[t] = (freq[t] || 0) + 1;
  const common = new Set(Object.entries(freq).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([t]) => Number(t)));
  const sigs = new Map(rel.map((g) => [g.appid, g.tags.filter((t) => !common.has(t)).slice(0, 5)]));
  const HIT = 500;
  const base = rel.filter((g) => g.reviews >= HIT).length / rel.length;
  const indie = new Map(parseCsv(readFileSync('out/hits.csv', 'utf8')).filter((h) => h.team === 'self-published').map((h) => [Number(h.appid), h]));
  const cands = rel.filter((g) => indie.has(g.appid) && g.ts <= now);
  const out = cands.map((g) => {
    const s = sigs.get(g.appid);
    const sim = s.length >= 2 ? rel.filter((o) => o.appid !== g.appid && sigs.get(o.appid).filter((t) => s.includes(t)).length >= 2) : [];
    const days = Math.max(1, (now - g.ts) / DAY);
    return { g, s, sim, days, perDay: g.reviews / days, recent: sim.filter((o) => now - o.ts <= 90 * DAY).length, hits: sim.filter((o) => o.reviews >= HIT) };
  });
  const pDemand = pctRank(out.map((x) => x.perDay)), pAge = pctRank(out.map((x) => -x.days));
  const crowd = out.map((x) => x.sim.length + 2 * x.recent), pCrowd = pctRank(crowd);
  const odds = out.map((x) => shrink(x.hits.length, x.sim.length, base)), pOdds = pctRank(odds);
  const rows = out.map((x, i) => {
    const demand = pDemand(x.perDay), momentum = pAge(-x.days), room = 100 - pCrowd(crowd[i]), oddsP = pOdds(odds[i]);
    const score = Math.round(0.3 * demand + 0.2 * momentum + 0.3 * room + 0.2 * oddsP);
    const rate = x.sim.length ? (100 * x.hits.length) / x.sim.length : 0;
    return { _key: x.s, _id: x.g.appid, name: x.g.name, url: `https://store.steampowered.com/app/${x.g.appid}`,
      img: `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${x.g.appid}/header.jpg`,
      score, verdict: verdict(room), demand, momentum, room, odds: oddsP, similar: x.sim.length, similar_90d: x.recent, similar_hits: x.hits.length,
      similar_examples: x.hits.sort((a, b) => b.reviews - a.reviews).slice(0, 5).map((o) => o.name).join(' · '),
      facts: `${k(x.g.reviews)} reviews in ${Math.round(x.days)} days · ${x.g.price ? '$' + x.g.price : 'free'} · ${x.s.map((t) => tagName[t]).filter(Boolean).join(', ')}`,
      why: `${k(x.perDay)} reviews a day; ${x.sim.length} similar games in ${win} days (${x.recent} in the last 90); ${x.hits.length} broke out (${rate.toFixed(1)}%, all Steam ${(100 * base).toFixed(1)}%)` };
  });
  // one per kind: skip a game sharing 3+ defining tags with one already picked
  return top10(rows, (a, b) => a._key.filter((t) => b._key.includes(t)).length >= 3);
}

// ---------------- Roblox
const FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'in', 'on', 'for', 'with', 'your', 'my', 'be', 'is', 'it', 'up', 'x', 'vs', 'new', 'update', 'upd', 'event', 'simulator', 'tycoon', 'obby', 'game', 'roblox']);
const words = (n) => String(n).toLowerCase().replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}\s]/gu, ' ').split(/\s+/).filter(Boolean);
const pattern = (n) => { const w = words(n); const i = w.findIndex((x) => ['steal', 'grow', 'build', 'raise', 'throw', 'escape', 'survive', 'catch', 'hatch', 'sell', 'eat', 'fling', 'dig', 'mine', 'fish', 'feed', 'merge'].includes(x)); return i >= 0 && ['a', 'an', 'the', 'your'].includes(w[i + 1]) ? w[i] + ' a' : i >= 0 ? w[i] : ''; };
function roblox() {
  if (!existsSync('data/roblox.json')) return null;
  const games = read('data/roblox.json').games.filter((g) => g.playing > 0);
  const hist = existsSync('data/roblox-history.json') ? read('data/roblox-history.json') : {};
  const growth = (g) => {
    const rows = hist[g.universeId]?.rows; if (!rows || rows.length < 37) return null;
    const avg = (a) => a.reduce((s, r) => s + r[1], 0) / a.length;
    const last = avg(rows.slice(-7)), before = avg(rows.slice(-37, -30));
    return before > 0 ? (100 * (last - before)) / before : null;
  };
  const BIG = 1000;
  const base = games.filter((g) => g.playing >= BIG).length / games.length;
  const sub = (g) => (g.genre_l1 || '?') + (g.genre_l2 ? ' / ' + g.genre_l2 : '');
  const keyw = (g) => new Set(words(g.name).filter((x) => !FILLER.has(x) && x.length > 2));
  const info = new Map(games.map((g) => [g, { sub: sub(g), w: keyw(g), p: pattern(g.name) }]));
  const out = games.map((g) => {
    const me = info.get(g);
    const genre = games.filter((o) => o !== g && info.get(o).sub === me.sub);
    // clones: any genre, same title pattern ("Steal a …") or a shared title word plus the same top genre
    const clones = games.filter((o) => { if (o === g) return false; const it = info.get(o); return (me.p && it.p === me.p) || ((o.genre_l1 === g.genre_l1) && [...it.w].some((x) => me.w.has(x))); });
    const days = Math.max(1, (now - Date.parse(g.created)) / DAY);
    const recent = genre.filter((o) => now - Date.parse(o.created) <= 90 * DAY).length;
    return { g, genre, clones, days, gr: growth(g), recent, big: genre.filter((o) => o.playing >= BIG), sub: me.sub };
  });
  const pDemand = pctRank(out.map((x) => x.g.playing));
  const pGrowth = pctRank(out.map((x) => x.gr).filter((v) => v != null)), pAge = pctRank(out.map((x) => -x.days));
  const crowd = out.map((x) => x.genre.length + 3 * x.clones.length + 2 * x.recent), pCrowd = pctRank(crowd);
  const odds = out.map((x) => shrink(x.big.length, x.genre.length, base)), pOdds = pctRank(odds);
  const nm = (n) => n.replace(/\[[^\]]*\]|\([^)]*\)/g, '').replace(/[^\p{L}\p{N}\s'!?:&.,+-]/gu, '').replace(/\s+/g, ' ').trim();
  const rows = out.map((x, i) => {
    const demand = pDemand(x.g.playing), momentum = x.gr != null ? pGrowth(x.gr) : pAge(-x.days), room = 100 - pCrowd(crowd[i]), oddsP = pOdds(odds[i]);
    const score = Math.round(0.3 * demand + 0.2 * momentum + 0.3 * room + 0.2 * oddsP);
    const likes = x.g.up + x.g.down ? Math.round((100 * x.g.up) / (x.g.up + x.g.down)) : null;
    const ex = [...x.clones.sort((a, b) => b.playing - a.playing), ...x.genre.sort((a, b) => b.playing - a.playing)];
    return { _key: x.sub, _clones: new Set(x.clones), _g: x.g, name: nm(x.g.name),
      url: `https://www.roblox.com/games/${x.g.rootPlaceId}`, img: '',
      score, verdict: verdict(room), demand, momentum, room, odds: oddsP, similar: x.genre.length, similar_90d: x.recent, similar_hits: x.big.length, clones: x.clones.length,
      similar_examples: [...new Set(ex.map((o) => nm(o.name)))].slice(0, 5).join(' · '),
      facts: `${k(x.g.playing)} playing now · ${k(x.g.visits)} visits${likes != null ? ` · ${likes}% likes` : ''} · made ${new Date(Date.parse(x.g.created)).toISOString().slice(0, 10)} · ${x.sub}`,
      why: `${k(x.g.playing)} playing${x.gr != null ? `, ${x.gr > 0 ? '+' : ''}${x.gr.toFixed(0)}% vs 30 days earlier` : ''}; ${x.clones.length} look-alikes by title, ${x.genre.length} others in ${x.sub} (${x.recent} made in the last 90 days), ${x.big.length} of them with 1,000+ playing` };
  });
  // one per kind: no look-alike of a picked game, at most 2 per sub-genre
  return top10(rows, (a, b) => a._clones.has(b._g) || b._clones.has(a._g), (r, picked) => picked.filter((p) => p._key === r._key).length >= 2);
}

// best score first, one game per kind
function top10(rows, same, full = () => false) {
  rows.sort((a, b) => b.score - a.score);
  const picked = [];
  for (const r of rows) {
    if (picked.some((p) => same(p, r)) || full(r, picked)) continue;
    picked.push(r);
    if (picked.length === 10) break;
  }
  const top = picked.map((r, i) => ({ ...r, list: 'top', rank: i + 1 }));
  // the contrast: the most-played games whose kind is saturated (bottom 30% for room)
  const crowded = rows.filter((r) => r.verdict === 'saturated').sort((a, b) => b.demand - a.demand);
  const shown = [];
  for (const r of crowded) { if (shown.some((p) => same(p, r))) continue; shown.push(r); if (shown.length === 5) break; }
  return [...top, ...shown.map((r, i) => ({ ...r, list: 'crowded', rank: i + 1 }))];
}

const s = steam(), r = roblox();
if (r) await addThumbs(r);
if (s) write('out/top_steam.csv', s, COLS);
if (r) write('out/top_roblox.csv', r, COLS);
for (const [n, l] of [['Steam', s], ['Roblox', r]]) if (l) console.log(`${n}:\n` + l.map((x) => `${x.list} ${x.rank}. ${x.name}  ${x.score} (${x.verdict}; d${x.demand} m${x.momentum} r${x.room} o${x.odds})  similar ${x.similar}, clones ${x.clones ?? '-'}, 90d ${x.similar_90d}, hits ${x.similar_hits}`).join('\n'));
