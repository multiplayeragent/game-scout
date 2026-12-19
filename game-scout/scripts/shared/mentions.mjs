// Games named in an idea's text (its pitch, ways to build it, evidence, confidence): each becomes a link on the
// dashboard, with a hover card (thumbnail and numbers). Built from this run's data in out/, then every saved run in
// history/ for games that have left the lists, plus the idea's own refs. Run from the workspace.
//   const M = await mentionIndex();  M.find([text, …], extraRefs) → [{ name, match, url, img, platform, detail }]
// Thumbnails (linked, not downloaded): Steam = the store header image; Roblox = the icon from Roblox's public
// thumbnails API; web and mobile games = the page's link-preview image (og:image). Cached in data/thumbs.json.
// Fixes for names the matcher gets wrong: data/mention-fixes.json in the workspace,
//   { "skip": ["Chess"], "alias": { "how the text says it": "the game's name in the data" } }
// skip = game names that are also ordinary words in the text; alias = names written shorter or differently.
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';

const fixes = existsSync('data/mention-fixes.json') ? JSON.parse(readFileSync('data/mention-fixes.json', 'utf8')) : {};
// real game names that are also everyday words or genre labels, so they never become links
const SKIP = ['Black', 'Impostor', 'Chess', 'Clicker', 'Tycoon', 'Obby', 'Survival', 'Horror', 'Racing', 'Puzzle', 'Party', 'Simulator', ...(fixes.skip || [])], ALIAS = fixes.alias || {};

export const readCsv = (f) => {
  if (!existsSync(f)) return [];
  const t = readFileSync(f, 'utf8'); const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && t[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length > 1).map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
};
const k = (n) => { n = Number(n); return !Number.isFinite(n) ? '' : n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e3 ? Math.round(n / 1e3) + 'k' : String(n); };
const day = (d) => { const t = Date.parse(d); return Number.isFinite(t) ? new Date(t).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : ''; };
// the name as people write it: no emoji, no [UPDATE] or (tags), single spaces
export const clean = (s) => String(s).replace(/[’‘]/g, "'").replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, ' ').replace(/[^\p{L}\p{N}\s'’!?:&.,+-]/gu, ' ').replace(/\s+/g, ' ').replace(/^[\s:,.-]+|[\s:,-]+$/g, '').trim();
const placeId = (url) => (/\/games\/(\d+)/.exec(url || '') || [])[1];
const appId = (url) => (/\/app\/(\d+)/.exec(url || '') || [])[1];

export async function mentionIndex() {
  const all = [];
  let from = '', rank = 0;   // rank 0 = this run; older runs only fill names this run lacks
  const add = (g) => { const c = clean(g.name); if (c.length >= 3 && !SKIP.includes(c)) all.push({ ...g, clean: c, rank, detail: from ? [...g.detail, `numbers from the ${from} run (not on this run's lists)`] : g.detail }); };
  // this run (out/), then every saved run, newest first: ideas can name games that have since left the lists
  const dirs = ['out', ...(existsSync('history') ? readdirSync('history').filter((d) => /^\d{4}-\d\d-\d\d/.test(d)).sort().reverse().map((d) => `history/${d}`) : [])];
  for (const dir of dirs) {
  from = dir === 'out' ? '' : day(dir.slice(8, 18)); rank = dirs.indexOf(dir);
  for (const g of readCsv(`${dir}/roblox_games.csv`)) add({ name: g.name, url: g.url, platform: 'Roblox', size: Number(g.players_now) * 50,
    detail: [`${k(g.players_now)} playing now`, g.visits && `${k(g.visits)} visits`, g.like_pct && `${g.like_pct}% likes`, g.created && `made ${day(g.created)}`, g.growth_30d_pct && `${Number(g.growth_30d_pct) > 0 ? '+' : ''}${g.growth_30d_pct}% in 30 days`, g.style, g.creator && `by ${g.creator}`].filter(Boolean) });
  for (const g of readCsv(`${dir}/web.csv`)) add({ name: g.name, url: g.url, platform: g.site, size: Number(g.plays) || 0,
    detail: [g.plays && `${k(g.plays)} plays`, g.rating, g.is_new === 'yes' && 'new on the site', g.genre, g.multiplayer === 'yes' && 'multiplayer'].filter(Boolean) });
  for (const g of readCsv(`${dir}/hits.csv`)) add({ name: g.name, url: g.url, platform: 'Steam', size: Number(g.reviews) * 30,
    detail: [`${k(g.reviews)} reviews`, g.positive_pct && `${g.positive_pct}% positive`, g.price && (Number(g.price) ? `$${g.price}` : 'free'), g.released && `released ${day(g.released)}`, g.est_revenue && `about $${k(g.est_revenue)} revenue (estimate)`].filter(Boolean), blurb: g.blurb });
  for (const g of readCsv(`${dir}/rising.csv`)) if (g.platform !== 'Roblox') add({ name: g.name, url: g.url, platform: g.platform, size: Number(g.metric) || 0,
    detail: [g.metric && `${k(g.metric)} ${g.metric_label}`, g.released && `released ${day(g.released)}`, g.genre, g.by && `by ${g.by}`].filter(Boolean) });
  }
  from = ''; rank = 0;
  // one entry per name: the biggest game wins (the same name on two sites is usually the same game)
  const by = new Map();
  for (const g of all) { const key = g.clean.toLowerCase(), o = by.get(key); if (!o || g.rank < o.rank || (g.rank === o.rank && g.size > o.size)) by.set(key, g); }
  const list = [...by.values()].sort((a, b) => b.clean.length - a.clean.length);
  const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

  return {
    // games named in these texts; case-sensitive, whole words, longest names first so a short name inside a longer one is skipped
    async find(texts, extra = []) {
      const text = texts.filter(Boolean).join('\n').replace(/[’‘]/g, "'");   // same length: positions still line up
      const found = [], taken = [];
      const hit = (g, re, label = g.clean) => {
        for (const m of text.matchAll(re)) {
          const a = m.index, b = a + m[0].length;
          if (taken.some(([x, y]) => a < y && b > x)) continue;
          taken.push([a, b]);
          if (!found.some((f) => f.match === m[0])) found.push({ ...g, match: m[0], name: clean(g.name) || label });
        }
      };
      for (const [said, real] of Object.entries(ALIAS)) {
        const g = by.get(clean(real).toLowerCase()) || extra.find((e) => clean(e.name) === clean(real));
        if (g) hit(g, new RegExp(`(?<![\\p{L}\\p{N}])${esc(said)}(?![\\p{L}\\p{N}])`, 'gu'), said);
      }
      // the full name first, then its short forms: without a trailing ! or ?, and the part before a subtitle
      // ("Tank Masters - Idle Tanks" → "Tank Masters"); a short form needs two words or 6+ letters
      const forms = (c) => { const f = [c, c.replace(/[!?.]+$/, '')]; const head = c.split(/\s*[:\u2013\u2014]\s+|\s+-\s+/)[0].replace(/[!?.]+$/, ''); if (head !== c && (head.includes(' ') || head.length >= 6)) f.push(head); return [...new Set(f)].filter((x) => x.length >= 4); };
      const cands = [...extra.map((e) => ({ ...e, clean: clean(e.name) })), ...list];
      for (const pass of [0, 1]) for (const g of cands) {
        if (g.clean.length < 4 && !extra.includes(g)) continue;
        const fs = forms(g.clean); const use = pass === 0 ? fs.slice(0, 1) : fs.slice(1);
        for (const f of use) if (!SKIP.includes(f)) hit(g, new RegExp(`(?<![\\p{L}\\p{N}])${esc(f)}(?![\\p{L}\\p{N}])`, 'gu'));
      }
      return found.map(({ size, clean: c, rank: _r, ...g }) => g);
    },
  };
}

// thumbnails for the games found (only those: a few dozen per run)
export async function addThumbs(games) {
  const cache = existsSync('data/thumbs.json') ? JSON.parse(readFileSync('data/thumbs.json', 'utf8')) : {};
  const ids = [...new Set(games.map((g) => placeId(g.url)).filter((id) => id && !(('rbx:' + id) in cache)))];
  for (let i = 0; i < ids.length; i += 50) {
    try {
      const r = await fetch(`https://thumbnails.roblox.com/v1/places/gameicons?placeIds=${ids.slice(i, i + 50).join(',')}&size=256x256&format=Png&isCircular=false`);
      for (const t of (await r.json()).data || []) if (t.state === 'Completed' && /^https:\/\/[\w.-]+\.rbxcdn\.com\//.test(t.imageUrl || '')) cache['rbx:' + t.targetId] = t.imageUrl;
    } catch (e) { console.warn('Roblox icons:', e.message); }
    await new Promise((ok) => setTimeout(ok, 800));
  }
  for (const g of games) {
    if (g.img) continue;
    const pid = placeId(g.url), aid = appId(g.url);
    if (pid) { g.img = cache['rbx:' + pid] || ''; continue; }
    if (aid) { g.img = `https://shared.cloudflare.steamstatic.com/store_item_assets/steam/apps/${aid}/header.jpg`; continue; }
    if (!(g.url in cache)) {
      try {
        const r = await fetch(g.url, { headers: { 'user-agent': 'Mozilla/5.0 game-research' }, redirect: 'follow', signal: AbortSignal.timeout(15000) });
        const h = r.ok ? await r.text() : '';
        let img = h.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)?.[1] || h.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i)?.[1] || '';
        img = img.replace(/&amp;/g, '&');
        cache[g.url] = /^https:\/\//.test(img) ? img : '';
      } catch { cache[g.url] = ''; }
      await new Promise((ok) => setTimeout(ok, 800));
    }
    if (cache[g.url]) g.img = cache[g.url];
  }
  writeFileSync('data/thumbs.json', JSON.stringify(cache, null, 1));
  return games;
}
