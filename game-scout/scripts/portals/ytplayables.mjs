// YouTube Playables: every game in the Playables catalog (youtube.com/playables, Browse → All), with its plays,
// genre, developer, publisher, publish date and description, read from the public page and its "more" requests.
// Usage: node portals/ytplayables.mjs
//   → data/ytplayables.json, data/snapshots/ytplayables-<date>.json (plays per game, for plays a day since a
//     week ago), out/ytp_games.csv (one row per game), out/ytp_genres.csv (per genre), out/ytp_studios.csv
//     (per developer)
// YouTube rounds play counts (1.6M, 317K), so a small change on a big game doesn't show until it crosses a step.
import { writeFileSync, mkdirSync, readFileSync, readdirSync, existsSync } from 'node:fs';
import { group } from '../shared/groups.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (o, k, acc = []) => { if (!o || typeof o !== 'object') return acc; if (o[k]) acc.push(o[k]); for (const v of Object.values(o)) find(v, k, acc); return acc; };
const num = (s) => { const m = String(s || '').replace(/,/g, '').match(/([\d.]+)\s*([KMB]?)/i); return m ? Math.round(+m[1] * ({ K: 1e3, M: 1e6, B: 1e9 }[m[2].toUpperCase()] || 1)) : 0; };
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const writeCsv = (f, cols, rows) => writeFileSync(f, [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');
const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

async function get(url, opts = {}) {
  for (let i = 0; i < 4; i++) {
    try { const r = await fetch(url, { ...opts, headers: { 'User-Agent': UA, 'Accept-Language': 'en-US,en;q=0.9', ...(opts.headers || {}) }, signal: AbortSignal.timeout(30000) }); if (r.ok) return r; } catch {}
    await sleep(5000 * (i + 1));
  }
  throw new Error(`${url} did not answer`);
}

// 1. the catalog: the Browse tab's first 60, then 60 more per "continuation" request, A to Z
const h = await (await get('https://www.youtube.com/playables?hl=en&gl=US')).text();
const key = (h.match(/"INNERTUBE_API_KEY":"([^"]+)"/) || [])[1];
const ctx = JSON.parse((h.match(/"INNERTUBE_CONTEXT":(\{.*?\}),"INNERTUBE_CONTEXT_CLIENT_NAME/s) || [, 'null'])[1]);
const init = JSON.parse((h.match(/var ytInitialData = (\{.*?\});<\/script>/s) || [, 'null'])[1]);
if (!key || !ctx || !init) { console.error('the Playables page changed: no catalog data found'); process.exit(1); }
const tabs = find(init, 'tabRenderer');
const browse = tabs.find((t) => /browse/i.test(t.title || '')) || tabs[tabs.length - 1];
const cards = find(browse, 'miniGameCardViewModel');
let token = find(browse, 'continuationCommand').pop()?.token;
for (let i = 0; token && i < 300; i++) {
  await sleep(1000);
  const j = await (await get(`https://www.youtube.com/youtubei/v1/browse?key=${key}&prettyPrint=false`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ context: ctx, continuation: token }) })).json();
  const c = find(j, 'miniGameCardViewModel');
  cards.push(...c);
  token = c.length ? find(j, 'continuationCommand').pop()?.token : null;
  if (i % 5 === 4) console.log(`${cards.length} games read`);
}
const now = Date.now();
const byId = new Map();
for (const c of cards) {
  const path = c.onTap?.innertubeCommand?.commandMetadata?.webCommandMetadata?.url || '';
  const id = path.split('/').pop();
  if (!id || byId.has(id)) continue;
  const dlg = find(c, 'miniAppGameInfoDialogViewModel')[0] || {};
  const info = Object.fromEntries((dlg.infoRow || []).map((x) => [x.label, x.value]));
  const pub = Date.parse(info['Publish date'] || '');
  byId.set(id, {
    id, name: c.title || dlg.title || '', url: `https://www.youtube.com/playables/${id}`, genre: dlg.primaryGenre || c.genre || '',
    dev: (info.Developer || '').trim(), publisher: (info.Publisher || '').trim(), published: isNaN(pub) ? '' : new Date(pub).toISOString().slice(0, 10),
    plays: num(c.metadataText), desc: (dlg.description || '').replace(/\s+/g, ' ').slice(0, 300),
    img: (c.image?.sources || []).slice(-1)[0]?.url || '',
  });
}
const games = [...byId.values()];
// one studio under one name: 'Supersonic Studios LTD' and 'Supersonic Studios' are the same developer
const devKey = (d) => d.toLowerCase().replace(/[.,]/g, ' ').replace(/\b(ltd|llc|inc|limited|co|corp|gmbh|bv|pte|sas|srl|oy|ab|as|jsc|s a|studio|studios|games|game)\b/g, '').replace(/\s+/g, ' ').trim();
const devNames = new Map();
for (const g of games) if (g.dev) { const k = devKey(g.dev) || g.dev.toLowerCase(); const m = devNames.get(k) || new Map(); m.set(g.dev, (m.get(g.dev) || 0) + 1); devNames.set(k, m); }
for (const g of games) if (g.dev) g.studio = [...devNames.get(devKey(g.dev) || g.dev.toLowerCase())].sort((a, b) => b[1] - a[1])[0][0];
if (games.length < 100) { console.error(`only ${games.length} games read: the page may have changed; nothing saved`); process.exit(1); }
console.log(`${games.length} games, ${(games.reduce((a, g) => a + g.plays, 0) / 1e9).toFixed(2)}B plays`);

// 2. plays a day: lifetime (plays ÷ days since publish) and recent (against the snapshot nearest a week ago)
mkdirSync('data/snapshots', { recursive: true });
const today = day();
const snaps = readdirSync('data/snapshots').map((f) => (f.match(/^ytplayables-(\d{4}-\d{2}-\d{2})\.json$/) || [])[1]).filter((d) => d && d < today).sort();
const weekAgo = day(new Date(now - 6 * 864e5));
const base = snaps.filter((d) => d <= weekAgo).pop() || snaps[0];
const old = base ? JSON.parse(readFileSync(`data/snapshots/ytplayables-${base}.json`, 'utf8')) : null;
const span = base ? Math.max(1, Math.round((Date.parse(today) - Date.parse(base)) / 864e5)) : 0;
for (const g of games) {
  const age = g.published ? Math.max(1, Math.round((now - Date.parse(g.published)) / 864e5)) : '';
  Object.assign(g, { group: group(`${g.genre} ${g.name}`), age_days: age, per_day: age ? Math.round(g.plays / age) : '', is_new: age !== '' && age <= 30 ? 'yes' : 'no' });
  const was = old?.plays?.[g.id];
  g.recent_per_day = old && was != null ? Math.max(0, Math.round((g.plays - was) / span)) : '';
  g.recent_days = old && was != null ? span : '';
}
writeFileSync(`data/snapshots/ytplayables-${today}.json`, JSON.stringify({ at: new Date().toISOString(), plays: Object.fromEntries(games.map((g) => [g.id, g.plays])) }));
writeFileSync('data/ytplayables.json', JSON.stringify({ at: new Date().toISOString(), since: base || null, games }, null, 1));

// 3. the tables
mkdirSync('out', { recursive: true });
games.sort((a, b) => b.plays - a.plays).forEach((g, i) => (g.rank = i + 1));
writeCsv('out/ytp_games.csv', ['rank', 'name', 'url', 'genre', 'group', 'studio', 'dev', 'publisher', 'published', 'age_days', 'is_new', 'plays', 'per_day', 'recent_per_day', 'recent_days', 'desc', 'img'], games);
const total = games.reduce((a, g) => a + g.plays, 0);
const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : 0; };
const roll = (key) => {
  const m = new Map();
  for (const g of games) { const k = g[key] || '(none)'; if (!m.has(k)) m.set(k, []); m.get(k).push(g); }
  return [...m.entries()].map(([k, gs]) => {
    const plays = gs.reduce((a, g) => a + g.plays, 0), fresh = gs.filter((g) => g.age_days !== '' && g.age_days <= 90);
    const recent = gs.some((g) => g.recent_per_day !== '') ? gs.reduce((a, g) => a + (Number(g.recent_per_day) || 0), 0) : '';
    return { [key]: k, games: gs.length, plays, share_pct: total ? +(100 * plays / total).toFixed(1) : 0, median_plays: median(gs.map((g) => g.plays)),
      new_90d: fresh.length, new_share_pct: plays ? +(100 * fresh.reduce((a, g) => a + g.plays, 0) / plays).toFixed(1) : 0, recent_per_day: recent,
      top_games: gs.slice(0, 3).map((g) => g.name).join(' · '), top_json: JSON.stringify(gs.slice(0, 5).map((g) => ({ name: g.name, url: g.url, plays: g.plays }))) };
  }).sort((a, b) => b.plays - a.plays);
};
const genres = roll('genre').map((r) => ({ ...r, group: group(r.genre) }));
writeCsv('out/ytp_genres.csv', ['genre', 'group', 'games', 'plays', 'share_pct', 'median_plays', 'new_90d', 'new_share_pct', 'recent_per_day', 'top_games', 'top_json'], genres);
const studios = roll('studio').filter((r) => r.studio !== '(none)').slice(0, 100).map((r, i) => ({ rank: i + 1, ...r, genres: [...new Set(games.filter((g) => g.studio === r.studio).map((g) => g.genre))].slice(0, 4).join(' · ') }));
writeCsv('out/ytp_studios.csv', ['rank', 'studio', 'games', 'plays', 'share_pct', 'median_plays', 'new_90d', 'new_share_pct', 'recent_per_day', 'genres', 'top_games', 'top_json'], studios);
console.log(`out/ytp_games.csv ${games.length} games, out/ytp_genres.csv ${genres.length} genres, out/ytp_studios.csv ${studios.length} studios${base ? `, plays a day since ${base}` : ', no earlier snapshot yet'}`);
