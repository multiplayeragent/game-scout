// Web portals: CrazyGames (hot, new, top per category, with total plays) and Poki (home page
// order and category pages; Poki shows no play counts, so it is rank only).
// Usage: node portals/collect.mjs → data/portals.json + data/snapshots/portals-<date>.json
import { writeFileSync, mkdirSync } from 'node:fs';

const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) GameScout research' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function html(url) {
  for (let i = 0; i < 4; i++) {
    const r = await fetch(url, { headers: UA, redirect: 'follow' });
    if (r.ok) return r.text();
    if (r.status === 404) return null;
    await sleep(3000 * (i + 1));
  }
  return null;
}

// ---- CrazyGames
const CG_CATS = ['action', 'adventure', 'basketball', 'beauty', 'bike', 'car', 'card', 'casual', 'clicker', 'controller', 'driving',
  'escape', 'fps', 'horror', 'io', 'mahjong', 'multiplayer', 'pool', 'puzzle', 'shooting', 'soccer', 'sports', 'stickman',
  'tower-defense', '2-player', 'idle', 'merge', 'simulation', 'strategy', 'racing', 'sandbox', 'survival', 'zombie', 'cooking', 'fighting'];
const cg = new Map();
function addCg(items, list) {
  (items || []).forEach((x, i) => {
    const e = cg.get(x.slug) || { slug: x.slug, name: x.name, category: x.categoryName, plays: x.totalPlays, likes: x.totalLikes,
      votes: x.totalVotes, year: x.releaseYear, mobile: x.mobileFriendly, mp: Array.isArray(x.multiplayerOptions) ? x.multiplayerOptions.length > 0 : !!x.multiplayerOptions,
      iap: x.hasIap, original: x.isOriginal, lists: {} };
    e.lists[list] = Math.min(e.lists[list] ?? 999, i + 1);
    cg.set(x.slug, e);
  });
}
const nextData = (h) => { const m = h && h.match(/<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s); return m ? JSON.parse(m[1]).props.pageProps : null; };
for (const [path, list] of [['', 'home'], ['hot', 'hot'], ['new', 'new'], ['updated', 'updated']]) {
  const pp = nextData(await html(`https://www.crazygames.com/${path}`));
  if (!pp) { console.log('cg', path, 'none'); continue; }
  if (pp.games?.items) addCg(pp.games.items, list);
  for (const [k, v] of Object.entries(pp)) if (v?.items && k !== 'games') addCg(v.items, `${list}:${k}`);
  console.log('cg', path, cg.size);
  await sleep(800);
}
for (const c of CG_CATS) {
  const pp = nextData(await html(`https://www.crazygames.com/c/${c}`)) || nextData(await html(`https://www.crazygames.com/t/${c}`));
  if (!pp) { console.log('cg cat', c, 'none'); continue; }
  addCg(pp.topGames, `cat:${c}`);
  addCg(pp.topMobileGames, `catmobile:${c}`);
  await sleep(800);
}
console.log('crazygames', cg.size);

// ---- Poki
function pokiState(h) {
  if (!h) return null;
  const tag = 'window.INITIAL_STATE = JSON.parse(';
  const i = h.indexOf(tag); if (i < 0) return null;
  let j = i + tag.length + 1;
  while (!(h[j] === '"' && h[j - 1] !== '\\')) j++;
  return JSON.parse(JSON.parse(h.slice(i + tag.length, j + 1)));
}
function gameLists(st) {
  const out = [];
  const walk = (o, p, d) => {
    if (d > 10 || !o) return;
    if (Array.isArray(o)) { if (o.length && o[0]?.slug && o[0]?.developer !== undefined) out.push([p, o]); else o.forEach((x, k) => walk(x, p, d + 1)); }
    else if (typeof o === 'object') for (const k in o) walk(o[k], d === 0 ? k.split('(')[0] : p, d + 1);
  };
  walk(st.api?.queries, 'q', 0);
  return out;
}
const poki = new Map();
function addPoki(arr, list) {
  arr.forEach((x, i) => {
    const e = poki.get(x.slug) || { slug: x.slug, name: x.title, dev: x.developer, mobile: x.mobile, lists: {} };
    e.lists[list] = Math.min(e.lists[list] ?? 999, i + 1);
    poki.set(x.slug, e);
  });
}
const home = pokiState(await html('https://poki.com/en/'));
let cats = [];
if (home) {
  for (const [p, arr] of gameLists(home)) if (/getHomepage|getHomeSections/.test(p)) addPoki(arr, 'home');
  const q = home.api?.queries || {};
  for (const k in q) if (k.startsWith('getQuickSearchCategories') || k.startsWith('getTopSeoCategories')) cats.push(...(q[k].data || []).map((c) => c.slug));
}
cats = [...new Set([...cats, 'multiplayer', '2-player', 'io', 'idle', 'puzzle', 'shooting', 'racing', 'sports', 'action', 'girls', 'simulation', 'strategy', 'adventure', 'horror', 'merge'])];
for (const c of cats) {
  const st = pokiState(await html(`https://poki.com/en/${c}`));
  if (!st) { console.log('poki cat', c, 'none'); continue; }
  for (const [p, arr] of gameLists(st)) if (/Category|getPage|Tag/i.test(p) && arr.length >= 10) addPoki(arr, `cat:${c}`);
  await sleep(800);
}
console.log('poki', poki.size, 'cats', cats.length);

const at = new Date().toISOString();
const out = { at, crazygames: [...cg.values()], poki: [...poki.values()] };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/portals.json', JSON.stringify(out));
writeFileSync(`data/snapshots/portals-${at.slice(0, 10)}.json`, JSON.stringify(out));
