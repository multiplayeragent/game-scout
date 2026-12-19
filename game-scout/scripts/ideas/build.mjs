// The shortlists: Claude writes data/ideas.json (the main shortlist) and, when Roblox data was collected,
// data/roblox_ideas.json (ideas for Roblox players, same format); this script adds each reference game's link and
// pictures, and the idea's genre group numbers on the other platforms. In the Roblox file a plain-string ref is a
// game from out/roblox_games.csv (link, players now, icon); in the main file it is looked up on Steam.
// Input  data/ideas.json: { "ideas": [ { id, version, parent, idea, combo, group, pitch, evidence,
//          concept: { logline, players, session, core_loop[], multiplayer, progression, controls, art,
//                     shorts_hook, first_build[], later[], risks[] },
//          refs: ["Steam game name" | { name, url }], demand, gap, buildable, hook, mp_twist,
//          confidence (0–100), confidence_why, options: [{ name, how, why, confidence }], history[],
//          streamer: { parts: { watch, moments, chat, fresh, demand }, why } } ] }
// Also: data/streamer_ideas.json (+ data/streaming.json) → out/streamer_ideas.csv, and data/streamer-scores.json
// ({ "<game url>": { parts, why } }) → the streamer columns of out/top_steam.csv and out/top_roblox.csv.
// games_json: the games each idea's text names, with link, thumbnail and numbers (shared/mentions.mjs).
// (references/concepts.md describes each field.)
// Usage: node ideas/build.mjs → out/ideas.csv, out/roblox_ideas.csv (+ data/refs.json cache)
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { streamerCols, STREAMER_COLS } from '../shared/streamer.mjs';

const UA = { 'user-agent': 'Mozilla/5.0 game-research' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const LISTS = [['data/ideas.json', 'out/ideas.csv', 'Steam'], ['data/roblox_ideas.json', 'out/roblox_ideas.csv', 'Roblox']];
if (!read('data/ideas.json')?.ideas?.length) { console.error('data/ideas.json is missing or has no ideas'); process.exit(1); }

const parseCsv = (p) => {
  if (!existsSync(p)) return [];
  const lines = readFileSync(p, 'utf8').trim().split('\n');
  const head = lines.shift().split(',');
  return lines.map((l) => { const c = l.match(/("([^"]|"")*"|[^,]*)(,|$)/g).map((x) => x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"')); return Object.fromEntries(head.map((h, i) => [h, c[i]])); });
};
const genres = parseCsv('out/genres.csv');
const steamGames = read('data/steam-releases.json')?.games || [];
const norm = (s) => String(s).toLowerCase().replace(/[’']/g, "'").replace(/[^a-z0-9' ]/g, '').trim();

const cache = read('data/refs.json') || {};
async function steamRef(name) {
  if (cache[name]) return cache[name];
  let appid = steamGames.filter((g) => norm(g.name).startsWith(norm(name))).sort((a, b) => b.reviews - a.reviews)[0]?.appid;
  if (!appid) {
    const r = await fetch(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(name)}&cc=us&l=en`, { headers: UA });
    appid = r.ok ? (await r.json()).items?.[0]?.id : null;
  }
  if (!appid) { console.log('not found on Steam:', name); return null; }
  const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${appid}&cc=us&l=en`, { headers: UA });
  const d = r.ok ? (await r.json())?.[appid]?.data || {} : {};
  const reviews = steamGames.find((g) => g.appid === appid)?.reviews ?? null;
  cache[name] = { name: d.name || name, url: `https://store.steampowered.com/app/${appid}`, reviews,
    imgs: [d.header_image, ...(d.screenshots || []).slice(0, 3).map((s) => s.path_thumbnail)].filter(Boolean) };
  await sleep(1200);
  return cache[name];
}

// any other game page: its link-preview image (og:image), which most stores and game sites publish
async function pageImage(url) {
  const key = 'img:' + url;
  if (cache[key] !== undefined) return cache[key];
  let img = null;
  try {
    const r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(15000) });
    const h = r.ok ? await r.text() : '';
    img = h.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] || null;
    if (img) img = img.replace(/&amp;/g, '&');
    if (img && !/^https?:\/\//.test(img)) img = null;
  } catch {}
  cache[key] = img;
  await sleep(800);
  return img;
}

const cleanName = (s) => String(s).replace(/\[[^\]]*\]|\([^)]*\)/g, ' ').replace(/[^\p{L}\p{N}\s'’!?:&.,+-]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
const robloxGames = parseCsv('out/roblox_games.csv');
function robloxRef(name) {
  const g = robloxGames.filter((x) => cleanName(x.name) === cleanName(name)).sort((a, b) => b.players_now - a.players_now)[0];
  if (!g) { console.log('not on the Roblox lists:', name); return null; }
  return { name: cleanName(name) === name.toLowerCase() ? name : g.name.replace(/\[[^\]]*\]/g, '').trim(), url: g.url, players: Number(g.players_now) || null, imgs: [] };
}
const { mentionIndex, addThumbs } = await import(new URL('../shared/mentions.mjs', import.meta.url));
const M = await mentionIndex();

for (const [file, outFile, home] of LISTS) {
const src = read(file);
if (!src?.ideas?.length) { if (home === 'Roblox') console.log('no data/roblox_ideas.json: no Roblox shortlist this time'); continue; }
const rows = [];
for (const x of src.ideas) {
  const refs = [];
  for (const ref of x.refs || []) {
    if (typeof ref === 'string') { const r = home === 'Roblox' ? robloxRef(ref) : await steamRef(ref); if (r) refs.push(r); }
    else if (ref?.name) {
      const imgs = ref.imgs?.length ? ref.imgs : ref.url ? [await pageImage(ref.url)].filter(Boolean) : [];
      refs.push({ name: ref.name, url: ref.url || '', reviews: ref.reviews ?? null, imgs });
    }
  }
  const elsewhere = genres.filter((g) => g.group === x.group && g.platform !== home && Number(g.share_pct) >= 1)
    .map((g) => `${g.platform}: ${g.share_pct}% of players${g.growth_30d_pct ? `, ${Number(g.growth_30d_pct) > 0 ? '+' : ''}${g.growth_30d_pct}% in 30 days` : ''}${g.new_share_pct ? `, ${g.new_share_pct}% to games under 6 months old` : ''}`).join(' · ');
  const n = (k) => Number(x[k]) || 0;
  rows.push({ ...x, version: x.version || 1, parent: x.parent || '', concept_json: JSON.stringify(x.concept || {}),
    options_json: JSON.stringify((x.options || []).slice(0, 10).map((o) => ({ name: o.name || '', how: o.how || '', why: o.why || '', confidence: Number(o.confidence) || null }))),
    confidence: x.confidence ?? '', confidence_why: x.confidence_why || '',
    history_json: JSON.stringify((x.history || []).map((h) => ({ version: h.version || 1, idea: h.idea, pitch: h.pitch, logline: h.concept?.logline || '', total: ['demand', 'gap', 'buildable', 'hook', 'mp_twist'].reduce((s, k) => s + (Number(h[k]) || 0), 0) }))), refs_json: JSON.stringify(refs), elsewhere,
    references: refs.map((q) => q.name + (q.reviews ? ` (${(q.reviews / 1000).toFixed(1)}k reviews)` : q.players ? ` (${Math.round(q.players / 1000)}k playing)` : '')).join(', '),
    total: n('demand') + n('gap') + n('buildable') + n('hook') + n('mp_twist'), ...streamerCols(x.streamer) });
}
writeFileSync('data/refs.json', JSON.stringify(cache, null, 1));
// Roblox refs: their icons (the same cache the hover cards use)
const rrefs = rows.flatMap((r) => JSON.parse(r.refs_json)).filter((g) => /roblox\.com/.test(g.url) && !g.imgs.length);
if (rrefs.length) {
  const withImg = await addThumbs(rrefs.map((g) => ({ url: g.url })));
  for (const r of rows) r.refs_json = JSON.stringify(JSON.parse(r.refs_json).map((g) => { const w = withImg.find((x) => x.url === g.url); return w?.img && !g.imgs.length ? { ...g, imgs: [w.img] } : g; }));
}
// games named in each idea's text → games_json: the dashboard links them, with a hover card
for (const r of rows) {
  const c = r.concept || {}, opts = r.options || [];
  const extra = JSON.parse(r.refs_json).map((g) => ({ name: g.name, url: g.url, img: (g.imgs || [])[0] || '', platform: /roblox\.com/.test(g.url) ? 'Roblox' : /steampowered/.test(g.url) ? 'Steam' : '',
    detail: [g.reviews && `${Math.round(g.reviews / 1000)}k reviews`, g.players && `${Math.round(g.players / 1000)}k playing now`].filter(Boolean) }));
  r.games = await M.find([r.pitch, r.evidence, r.confidence_why, r.elsewhere, c.logline, c.multiplayer, c.shorts_hook, ...(c.risks || []), ...opts.flatMap((o) => [o.name, o.how, o.why])], extra);
}
await addThumbs(rows.flatMap((r) => r.games));
for (const r of rows) r.games_json = JSON.stringify(r.games);
// ties: higher demand first, then the stronger hook
rows.sort((a, b) => b.total - a.total || (Number(b.demand) || 0) - (Number(a.demand) || 0) || (Number(b.hook) || 0) - (Number(a.hook) || 0)).forEach((r, i) => { r.rank = i + 1; });
const cols = ['id', 'version', 'parent', 'rank', 'idea', 'combo', 'group', 'pitch', 'evidence', 'elsewhere', 'references', 'refs_json', 'concept_json', 'history_json', 'demand', 'gap', 'buildable', 'hook', 'mp_twist', 'total', 'confidence', 'confidence_why', 'options_json', 'games_json', ...STREAMER_COLS];
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
writeFileSync(outFile, [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');
console.log(`${outFile}:\n` + rows.map((r) => `${r.rank}. ${r.idea} (${r.total}/25${r.confidence !== '' ? `, ${r.confidence}% confidence` : ''}, ${JSON.parse(r.options_json).length} ways)`).join('\n'));
}

// ---- games streamers would play: data/streamer_ideas.json → out/streamer_ideas.csv (best score first), with this
// week's streaming numbers (data/streaming.json) in the first row's trends_json
const csvRows = (p) => {
  if (!existsSync(p)) return null;
  const text = readFileSync(p, 'utf8'), rows = []; let row = [], cell = '', inq = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inq) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else inq = false; } else cell += ch; }
    else if (ch === '"') inq = true; else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return { head, rows: rows.filter((x) => x.length > 1).map((x) => Object.fromEntries(head.map((h, i) => [h, x[i] ?? '']))) };
};
const qq = (v) => { const t = String(v ?? ''); return /[",\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
const writeRows = (f, cols, rows) => writeFileSync(f, [cols.join(','), ...rows.map((x) => cols.map((c) => qq(x[c])).join(','))].join('\n') + '\n');
const picksSrc = read('data/streamer_ideas.json');
if (picksSrc?.ideas?.length) {
  const trends = read('data/streaming.json');
  const picks = picksSrc.ideas.map((p) => {
    const games = (p.games || []).filter((g) => /^https:\/\//.test(g.url || '')).slice(0, 4).map((g) => ({ name: g.name, url: g.url, platform: g.platform || '', note: g.note || '' }));
    return { id: p.id, idea: p.idea, combo: p.kind || p.combo || '', group: p.group || '', pitch: p.pitch || '', evidence: p.evidence || '', ...streamerCols(p.streamer),
      concept_json: JSON.stringify(p.concept || {}), refs_json: '[]', games_json: '[]', streamed_json: JSON.stringify(games),
      options_json: JSON.stringify((p.options || []).slice(0, 10).map((o) => ({ name: o.name || '', how: o.how || '', why: o.why || '', confidence: Number(o.confidence) || null }))) };
  }).filter((p) => p.streamer !== '').sort((a, b) => b.streamer - a.streamer).map((p, i) => ({ rank: i + 1, ...p }));
  if (picks.length && trends?.summary) picks[0].trends_json = JSON.stringify({ at: trends.at || '', summary: trends.summary, top: trends.top || [], sources: (trends.sources || []).filter((x) => /^https:\/\//.test(x.url || '')) });
  writeRows('out/streamer_ideas.csv', ['id', 'rank', 'idea', 'combo', 'group', 'pitch', 'evidence', ...STREAMER_COLS, 'concept_json', 'refs_json', 'games_json', 'streamed_json', 'options_json', 'trends_json'], picks);
  console.log(`out/streamer_ideas.csv: ${picks.length} streamer picks`);
}
// ---- the top-10 games' streamer scores (Claude's, in data/streamer-scores.json, keyed by the game's link)
const topScores = read('data/streamer-scores.json');
if (topScores) for (const f of ['out/top_steam.csv', 'out/top_roblox.csv']) {
  const t = csvRows(f); if (!t) continue;
  for (const x of t.rows) Object.assign(x, streamerCols(topScores[x.url]));
  writeRows(f, [...t.head.filter((c) => !STREAMER_COLS.includes(c)), ...STREAMER_COLS], t.rows);
  console.log(`${f}: ${t.rows.filter((x) => x.streamer !== '').length}/${t.rows.length} streamer scores`);
}
