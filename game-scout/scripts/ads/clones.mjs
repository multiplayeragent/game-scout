// Clones: how many games copy each top mobile game's type (the "Clones" column of the ads table).
// Each game gets a type and the earlier game the type comes from (Kingshot → kingdom defense, from Thronefall). The
// App Store and Steam are searched for that type, Claude reads every candidate and keeps only real clones (same core
// loop, not just the same genre), and the counts go into out/ads_games.csv.
// Usage: node ads/clones.mjs candidates [--fresh]       only search the stores (weekly; --fresh searches again now)
//        node ads/clones.mjs apply [--csv <file>]       only write the columns (default out/ads_games.csv)
//        node ads/clones.mjs todo [--fresh]             lists games with no type (writes data/clones-todo/types.txt, the
//                                                       prompt), searches the stores, writes data/clones-todo/<job>.txt per
//                                                       batch of candidates to judge
//        node ads/clones.mjs types <file>               add the types in <file> ({games, types}, as types.txt asks)
//        node ads/clones.mjs verdict <job> <file>       record a batch's answer ({"clones":["A1","S3",…]})
//   data/clone-types.json      { types: { <slug>: { type, origin, terms[], all[], steam_tags[], steam_query } }, games: { <game>: <slug> } }
//   data/clone-verdicts.json   { <slug>: { ios: { <trackId>: 1|0 }, steam: { <appid>: 1|0 } } }   kept for good
//   data/clones-candidates.json  the store search results per type (searched again after 6 days)
// Run from the workspace after ads/collect.mjs. Verdicts are kept, so a rerun only judges new candidates.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';

const DIR = 'data';
const TYPES = `${DIR}/clone-types.json`, VERDICTS = `${DIR}/clone-verdicts.json`, CANDS = 'data/clones-candidates.json';
const args = process.argv.slice(2);
const mode = ['candidates', 'apply', 'todo', 'types', 'verdict'].includes(args[0]) ? args[0] : 'todo';
const FRESH = args.includes('--fresh');
const CSV = args.includes('--csv') ? args[args.indexOf('--csv') + 1] : 'out/ads_games.csv';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const UA = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131 Safari/537.36' };
const readJSON = (f, d) => { try { return JSON.parse(readFileSync(f, 'utf8')); } catch { return d; } };
const norm = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '');
const own = (game, name) => { const a = norm(game).slice(0, 10), b = norm(name); return a.length >= 4 && b.startsWith(a); };
export const slugOf = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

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
  return { head, rows: rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) };
}
const q = (v) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
const writeCsv = (f, cols, rows) => writeFileSync(f, [cols.join(','), ...rows.map((r) => cols.map((c) => q(r[c])).join(','))].join('\n') + '\n');
export const COLS = ['clone_type', 'clone_origin', 'clones', 'clones_big', 'clones_new', 'clones_steam', 'clones_json'];

// ---- store search -------------------------------------------------------------------------------------------
async function itunes(term) {
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=software&country=us&limit=200`, { headers: UA });
      if (r.ok) return (await r.json()).results || [];
    } catch {}
    await sleep(15000 * (i + 1));
  }
  return [];
}
let tagIds = null;
async function steamTagIds() {
  if (tagIds) return tagIds;
  let list = readJSON('data/steam-tags.json', null);
  if (!Array.isArray(list) || !list.length) list = await (await fetch('https://store.steampowered.com/tagdata/populartags/english', { headers: UA })).json();
  tagIds = new Map(list.map((t) => [t.name.toLowerCase(), t.tagid]));
  tagIds.names = new Map(list.map((t) => [t.tagid, t.name]));
  return tagIds;
}
async function steam(tags, query) {
  const ids = await steamTagIds();
  const tg = tags.map((t) => ids.get(String(t).toLowerCase())).filter(Boolean);
  if (!tg.length) return null;
  const u = `https://store.steampowered.com/search/results/?term=${encodeURIComponent(query || '')}&start=0&count=100&tags=${tg.join(',')}&category1=998&infinite=1&cc=us&l=english`;
  const j = await (await fetch(u, { headers: UA })).json();
  const games = (j.results_html || '').split('<a href=').slice(1).map((b) => ({
    id: (b.match(/data-ds-appid="(\d+)"/) || [])[1],
    name: ((b.match(/<span class="title">([^<]+)</) || [])[1] || '').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"'),
    reviews: +((b.match(/the ([\d,]+) user reviews/) || [])[1] || '0').replace(/,/g, ''),
    tags: JSON.parse((b.match(/data-ds-tagids="(\[[^\]]*\])"/) || [])[1] || '[]').map((t) => ids.names.get(t)).filter(Boolean).slice(0, 6),
  })).filter((g) => g.id && g.name).map((g) => ({ ...g, url: `https://store.steampowered.com/app/${g.id}/` }));
  return { total: j.total_count || 0, tags: tg.length, games };
}
// one type → { at, ios: [...], steam: {...} }
export async function candidatesFor(t) {
  const seen = new Map();
  const res = (t.all || []).map((s) => { try { return new RegExp(s, 'i'); } catch { return null; } }).filter(Boolean);
  const pool = [];
  for (const term of t.terms || []) {
    for (const a of await itunes(term)) if ((a.genreIds || []).includes('6014')) pool.push(a);
    await sleep(3500);
  }
  // the type's own words keep the search on topic; skip them if they leave almost nothing (a bad pattern)
  const keep = pool.filter((a) => res.every((r) => r.test(`${a.trackName} ${a.description || ''}`)));
  for (const a of keep.length >= 20 || !res.length ? keep : pool) seen.set(String(a.trackId), {
    id: String(a.trackId), name: a.trackName, dev: a.artistName, ratings: a.userRatingCount || 0, released: (a.releaseDate || '').slice(0, 10),
    desc: (a.description || '').replace(/\s+/g, ' ').slice(0, 160), url: (a.trackViewUrl || '').split('?')[0],
  });
  let st = null;
  if ((t.steam_tags || []).length) { try { st = await steam(t.steam_tags, t.steam_query); } catch (e) { st = { error: e.message }; } await sleep(1500); }
  return { at: new Date().toISOString(), ios: [...seen.values()].sort((a, b) => b.ratings - a.ratings), steam: st };
}
export async function searchAll(types, { fresh = false, log = console.log } = {}) {
  const cands = readJSON(CANDS, {});
  for (const [slug, t] of Object.entries(types.types || {})) {
    if (!fresh && cands[slug] && Date.now() - Date.parse(cands[slug].at) < 6 * 864e5) continue;
    log(`searching the stores for "${t.type}"…`);
    cands[slug] = await candidatesFor(t);
    log(`  ${cands[slug].ios.length} App Store candidates, ${cands[slug].steam?.games?.length ?? 0} Steam`);
    mkdirSync('data', { recursive: true });
    writeFileSync(CANDS, JSON.stringify(cands));
  }
  return cands;
}

// ---- judging ------------------------------------------------------------------------------------------------
// what still needs a verdict: [{ slug, type, ios: [cand], steam: [cand] }]
export function unjudged(types, cands, verdicts) {
  return Object.entries(types.types || {}).map(([slug, t]) => {
    const v = verdicts[slug] || {}, c = cands[slug];
    if (!c) return null;
    const ios = c.ios.filter((a) => !(a.id in (v.ios || {})));
    const steam = (c.steam?.games || []).filter((g) => !(g.id in (v.steam || {})));
    return ios.length || steam.length ? { slug, t, ios, steam } : null;
  }).filter(Boolean);
}
export const judgePrompt = (t, ios, steam) => `You sort store listings for a game market report.
Game type: "${t.type}", the kind of game that comes from ${t.origin}.
A clone is a game whose main loop is this type: someone who likes the original would call it the same kind of game.
Same broad genre is not enough (a match-3 game is not a clone of a merge game; a casino slot is not a spin-and-raid game; an action RPG is not a hero collector). Remakes, sequels and the original itself count.

App Store listings (name, developer, ratings, start of the description):
${ios.map((a, i) => `A${i + 1}. ${a.name} | ${a.dev} | ${a.ratings} | ${a.desc}`).join('\n') || '(none)'}

Steam games (name, reviews, tags):
${steam.map((g, i) => `S${i + 1}. ${g.name} | ${g.reviews} | ${g.tags.join(', ')}`).join('\n') || '(none)'}

Reply with ONLY one JSON object, no markdown fences: {"clones":["A1","S3",…]} listing every clone (leave out everything else).`;
export function recordVerdicts(verdicts, slug, ios, steam, picked) {
  const set = new Set((picked || []).map((x) => String(x).toUpperCase()));
  const v = (verdicts[slug] ||= { ios: {}, steam: {} });
  v.ios ||= {}; v.steam ||= {};
  ios.forEach((a, i) => (v.ios[a.id] = set.has(`A${i + 1}`) ? 1 : 0));
  steam.forEach((g, i) => (v.steam[g.id] = set.has(`S${i + 1}`) ? 1 : 0));
}

// ---- columns ------------------------------------------------------------------------------------------------
export function countsFor(game, t, c, v) {
  const yearAgo = Date.now() - 365 * 864e5;
  const ios = (c?.ios || []).filter((a) => v?.ios?.[a.id] === 1 && !own(game, a.name));
  const steam = (c?.steam?.games || []).filter((g) => v?.steam?.[g.id] === 1 && !own(game, g.name));
  const top = [...ios.slice(0, 6).map((a) => ({ n: a.name, d: a.dev, r: a.ratings, s: 'App Store', u: a.url, y: a.released.slice(0, 4) })),
    ...steam.sort((a, b) => b.reviews - a.reviews).slice(0, 3).map((g) => ({ n: g.name, r: g.reviews, s: 'Steam', u: g.url }))];
  return {
    clone_type: t.type, clone_origin: t.origin, clones: ios.length,
    clones_big: ios.filter((a) => a.ratings >= 1e4).length,
    clones_new: ios.filter((a) => Date.parse(a.released) > yearAgo).length,
    clones_steam: c?.steam && !c.steam.error ? steam.length : '',
    clones_json: JSON.stringify(top),
  };
}
export function apply(file = CSV, log = console.log) {
  const types = readJSON(TYPES, { types: {}, games: {} }), cands = readJSON(CANDS, {}), verdicts = readJSON(VERDICTS, {});
  if (!existsSync(file)) { log(`${file} is missing: run ads/collect.mjs first`); return; }
  const { head, rows } = parseCsv(readFileSync(file, 'utf8'));
  const cols = [...head.filter((c) => !COLS.includes(c)), ...COLS];
  let n = 0;
  for (const r of rows) {
    const slug = types.games?.[r.name], t = slug && types.types[slug];
    const done = t && cands[slug] && verdicts[slug];
    Object.assign(r, done ? countsFor(r.name, t, cands[slug], verdicts[slug]) : Object.fromEntries(COLS.map((c) => [c, t && c === 'clone_type' ? t.type : t && c === 'clone_origin' ? t.origin : ''])));
    if (done) n++;
  }
  writeCsv(file, cols, rows);
  log(`${file}: clones for ${n}/${rows.length} games`);
}

export const typesPrompt = (types, games) => `Name the game type of each game below, for counting its clones in the App Store and on Steam.
A type is the core loop a player would recognise (e.g. "Kingdom defense + 4X", "Merge-2 + story", "Color sort puzzle"), and its origin is the earlier game the type comes from, with its year (e.g. "Thronefall (2023)"). Look a game up on the web if you don't know it.
Reuse one of these existing types when a game fits it:
${Object.entries(types.types || {}).map(([s, t]) => `- ${s}: ${t.type} (from ${t.origin})`).join('\n') || '(none yet)'}

Games:
${games.map((g) => `- ${g.name} (${g.dev || 'unknown developer'})`).join('\n')}

Reply with ONLY one JSON object, no markdown fences:
{"games":{"<game name exactly as above>":"<type slug>"},"types":{"<new type slug, kebab-case>":{"type":"short plain name","origin":"Game (year)","terms":["3–4 App Store search phrases that find games of this type"],"all":["1–2 case-insensitive regexes that a listing's name+description must all match, e.g. \\\\bmerg"],"steam_tags":["2–3 Steam tag names that pick out this type, e.g. Tower Defense, City Builder; [] for a mobile-only type"],"steam_query":"optional one search word, or empty"}}}
Only list new types under "types".`;
export function mergeTypes(types, j) {
  for (const [slug, t] of Object.entries(j?.types || {})) {
    if (!t?.type || !Array.isArray(t.terms) || !t.terms.length) continue;
    types.types[slugOf(slug)] = { type: String(t.type).slice(0, 80), origin: String(t.origin || '').slice(0, 120), terms: t.terms.slice(0, 5).map(String),
      all: (t.all || []).slice(0, 3).map(String), steam_tags: (t.steam_tags || []).slice(0, 4).map(String), steam_query: String(t.steam_query || '').slice(0, 30) };
  }
  for (const [g, slug] of Object.entries(j?.games || {})) if (types.types[slugOf(slug)]) types.games[g] = slugOf(slug);
}

// ---- by hand: the prompts as files, the answers back in ---------------------------------------------------------
const TODO = 'data/clones-todo';
async function todo() {
  mkdirSync(TODO, { recursive: true });
  const types = readJSON(TYPES, { types: {}, games: {} });
  const rows = existsSync(CSV) ? parseCsv(readFileSync(CSV, 'utf8')).rows : [];
  const missing = rows.filter((r) => r.name && !types.games?.[r.name]);
  if (missing.length) { writeFileSync(`${TODO}/types.txt`, typesPrompt(types, missing)); console.log(`${missing.length} game(s) have no type: answer ${TODO}/types.txt, then run: clones.mjs types <answer file>`); }
  const cands = await searchAll(types, { fresh: FRESH });
  const verdicts = readJSON(VERDICTS, {}), jobs = [];
  for (const u of unjudged(types, cands, verdicts)) {
    for (let i = 0, k = 0, n = 1; i < u.ios.length || k < u.steam.length; i += 150, k += 100, n++) {
      const job = `${u.slug}-${n}`, ios = u.ios.slice(i, i + 150), steam = u.steam.slice(k, k + 100);
      writeFileSync(`${TODO}/${job}.txt`, judgePrompt(u.t, ios, steam));
      writeFileSync(`${TODO}/${job}.json`, JSON.stringify({ slug: u.slug, ios: ios.map((a) => a.id), steam: steam.map((g) => g.id) }));
      jobs.push(job);
    }
  }
  console.log(jobs.length ? `${jobs.length} batch(es) to judge in ${TODO}/: ${jobs.join(', ')}. Answer each <job>.txt, then: clones.mjs verdict <job> <answer file>; then: clones.mjs apply` : 'nothing to judge: run clones.mjs apply');
}
function verdict(job, file) {
  const j = readJSON(`${TODO}/${job}.json`, null), ans = readJSON(file, null);
  if (!j || !ans) { console.error(!j ? `no batch ${job} in ${TODO}/` : `${file} is not JSON`); process.exit(1); }
  const verdicts = readJSON(VERDICTS, {});
  recordVerdicts(verdicts, j.slug, j.ios.map((id) => ({ id })), j.steam.map((id) => ({ id })), ans.clones);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(VERDICTS, JSON.stringify(verdicts) + '\n');
  console.log(`${job}: ${(ans.clones || []).length} clones recorded`);
}
function addTypes(file) {
  const types = readJSON(TYPES, { types: {}, games: {} }), j = readJSON(file, null);
  if (!j) { console.error(`${file} is not JSON`); process.exit(1); }
  types.types ||= {}; types.games ||= {};
  mergeTypes(types, j);
  mkdirSync(DIR, { recursive: true });
  writeFileSync(TYPES, JSON.stringify(types, null, 1) + '\n');
  console.log(`${Object.keys(types.games).length} games have a type, ${Object.keys(types.types).length} types`);
}

if (import.meta.url === `file:///${process.argv[1].replace(/\\/g, '/')}` || process.argv[1]?.endsWith('clones.mjs')) {
  if (mode === 'candidates') await searchAll(readJSON(TYPES, { types: {} }), { fresh: FRESH });
  else if (mode === 'apply') apply(CSV);
  else if (mode === 'todo') await todo();
  else if (mode === 'types') addTypes(args[1]);
  else if (mode === 'verdict') verdict(args[1], args[2]);
  else await todo();
}
