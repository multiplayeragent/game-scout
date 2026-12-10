// Cross-platform: put Roblox, App Store, Google Play, the web portals and Steam into the same
// genre groups and measure each group's share of each platform's players.
// Usage: node cross/analyze.mjs
//   → out/genres.csv   one row per platform × genre group
//   → out/rising.csv   games that are new (≤ 180 days) and already big, or growing fast (Roblox)
//   → out/platforms.csv one row per platform: what was read, what "players" means there
//   → out/web.csv, out/roblox_styles.csv, out/roblox_games.csv
// Every source is optional: a platform whose data/*.json is missing is left out.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const NOW = Date.now(), DAY = 864e5, NEW_DAYS = 180;
const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const ageDays = (d) => { const t = typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d); return Number.isFinite(t) ? Math.max(1, Math.round((NOW - t) / DAY)) : null; };
const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const s = String(r[c] ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(','))].join('\n') + '\n';

// Genre groups (Claude's grouping). Order matters: the first rule that matches wins.
const RULES = [
  ['Horror & survival', /horror|surviv|zombie|escape|1 vs all|scary/i],
  ['Shooter', /shoot|fps|sniper|deathmatch|\bgun/i],
  ['Fighting & battle', /fight|battleground|brawl|\bpvp|arena|combat/i],
  ['Racing & driving', /racing|driv|\bcar\b|bike|vehicle|motor|drift|automobile/i],
  ['Sports', /sport|soccer|basket|football|golf|pool|tennis|baseball/i],
  ['Tycoon & idle', /tycoon|incremental|idle|clicker|merge|business/i],
  ['Strategy & tower defense', /strateg|tower|defen[cs]e|war\b|4x|rts/i],
  ['RPG & adventure', /rpg|role playing|role-playing|adventure|exploration|story|open world|dungeon|roguel/i],
  ['Board, card & casino', /board|card|casino|dice|chess|solitaire|mahjong|slots|poker|deckbuild/i],
  ['Puzzle & word', /puzzle|word|trivia|quiz|brain|match|logic|hidden object|sort/i],
  ['Simulation & roleplay', /sim|sandbox|physics|life|cooking|roleplay|avatar|dress|beauty|animal|girls|pet|farming|building|craft|crafting/i],
  ['Arcade & platformer', /arcade|obby|platform|runner|stickman|skill|music|rhythm|parkour|jump/i],
  ['Party & casual', /party|minigame|social|casual|family|kids|\.?io\b|two-player|2-player|coloring|childhood|educational|multiplayer/i],
  ['Action (mixed)', /action/i],
];
const group = (text) => (RULES.find(([, re]) => re.test(text || '')) || ['Other'])[0];

const rows = []; // { platform, name, genre, group, metric, released, age, url, mp, growth }
const platforms = [];

// ---- Roblox: metric = players right now
const rb = read('data/roblox.json'), hist = read('data/roblox-history.json') || {};
if (rb) {
  const avg = (r, from, to) => { const s = r.filter((x, i) => i >= from && i < to).map((x) => x[1]); return s.length ? s.reduce((a, b) => a + b, 0) / s.length : null; };
  for (const g of rb.games) {
    const h = hist[g.universeId]?.rows;
    let now7 = null, ago30 = null, ago90 = null;
    if (h?.length >= 35) { const n = h.length; now7 = avg(h, n - 7, n); ago30 = avg(h, n - 37, n - 30); ago90 = avg(h, 0, 7); }
    rows.push({ platform: 'Roblox', name: g.name, genre: g.genre_l2 || g.genre_l1 || '', group: group(g.genre_l2 || g.genre_l1),
      metric: g.playing || 0, released: g.created?.slice(0, 10), age: ageDays(g.created), mp: 'yes', by: g.creator,
      url: `https://www.roblox.com/games/${g.rootPlaceId}`, now7, ago30, ago90,
      growth30: now7 && ago30 ? Math.round(100 * (now7 / ago30 - 1)) : null, growth90: now7 && h.length >= 80 && ago90 ? Math.round(100 * (now7 / ago90 - 1)) : null });
  }
  platforms.push({ platform: 'Roblox', games: rb.games.length, metric: 'players right now', source: "Roblox's discovery lists (top playing, trending, up-and-coming, fun with friends, revisited) on 4 devices × 8 countries; history from RoWatcher (rowatcher.com, CC BY 4.0)", at: rb.at });
}

// ---- App Store: metric = rating count (a rough stand-in for players)
const APPLE = { 7001: 'Action', 7002: 'Adventure', 7003: 'Casual', 7004: 'Board', 7005: 'Card', 7006: 'Casino', 7009: 'Family', 7011: 'Music',
  7012: 'Puzzle', 7013: 'Racing', 7014: 'Role Playing', 7015: 'Simulation', 7016: 'Sports', 7017: 'Strategy', 7018: 'Trivia', 7019: 'Word' };
const ap = read('data/apple.json');
if (ap) {
  let n = 0;
  for (const a of ap.apps) {
    if (a.genre !== 'Games') continue;
    const best = Object.entries(a.ranks).filter(([k]) => APPLE[k.split(':')[1]]).sort((x, y) => x[1] - y[1])[0];
    if (!best) continue;
    const cat = APPLE[best[0].split(':')[1]];
    const sub = (a.genres || []).filter((x) => x !== 'Games' && x !== 'Entertainment').join(' ');
    n++;
    rows.push({ platform: 'App Store', name: a.name, genre: cat, group: group(`${cat} ${sub}`), metric: a.ratings || 0, released: a.released?.slice(0, 10),
      age: ageDays(a.released), mp: '', by: a.dev, url: a.url || `https://apps.apple.com/us/app/id${a.id}`, grossing: Object.keys(a.ranks).some((k) => k.startsWith('grossing')) ? 'yes' : 'no' });
  }
  platforms.push({ platform: 'App Store', games: n, metric: 'ratings (stand-in for players)', source: "Apple's free US chart feeds: top 100 free and top 100 grossing in each of 16 game categories; details from Apple's lookup API", at: ap.at });
}

// ---- Google Play: metric = installs
const PLAY = (c) => c.replace('GAME_', '').toLowerCase().replace(/_/g, ' ');
const pl = read('data/play.json');
if (pl) {
  let n = 0;
  for (const a of pl.apps) {
    if (!a.installs) continue;
    const best = Object.entries(a.ranks).sort((x, y) => x[1] - y[1])[0];
    const cat = PLAY(best[0].split(':')[1]);
    n++;
    rows.push({ platform: 'Google Play', name: a.name, genre: a.genre || cat, group: group(`${a.genre || ''} ${cat}`), metric: a.installs, released: a.released ? new Date(a.released).toISOString().slice(0, 10) : '',
      age: ageDays(a.released), mp: '', by: a.dev, url: a.url, grossing: Object.keys(a.ranks).some((k) => k.startsWith('grossing')) ? 'yes' : 'no' });
  }
  platforms.push({ platform: 'Google Play', games: n, metric: 'installs', source: 'Google Play US: top free and top grossing in each of 17 game categories; installs and release dates from each store page', at: pl.at });
}

// ---- CrazyGames: metric = total plays; "new" = on the New or Updated lists or released this year
const po = read('data/portals.json');
if (po) {
  const yr = new Date().getFullYear();
  for (const g of po.crazygames) {
    const isNew = Object.keys(g.lists).some((k) => /^new|^updated/.test(k)) || g.year === yr;
    const cats = Object.keys(g.lists).filter((k) => k.startsWith('cat:')).map((k) => k.slice(4)).join(' ');
    rows.push({ platform: 'CrazyGames', name: g.name, genre: g.category || '', group: group(`${cats} ${g.category}`), metric: g.plays || 0, released: g.year ? String(g.year) : '',
      age: isNew ? 90 : 400, mp: g.mp ? 'yes' : 'no', by: '', url: `https://www.crazygames.com/game/${g.slug}`,
      likes: g.likes, like_pct: g.votes ? Math.round(100 * g.likes / g.votes) : '', lists: g.lists });
  }
  platforms.push({ platform: 'CrazyGames', games: po.crazygames.length, metric: 'total plays', source: 'CrazyGames home, Hot, New and Updated pages plus the top games of 31 categories', at: po.at });

  // ---- Poki: no counts, so weight = 1 / rank on the home page or best category page
  for (const g of po.poki) {
    const cats = Object.entries(g.lists).filter(([k]) => k.startsWith('cat:') && !/multiplayer|two-player|skill|girls|brain/.test(k)).sort((a, b) => a[1] - b[1]);
    const home = g.lists.home;
    const w = Math.round(1000 / (home || 40 + Math.min(...Object.values(g.lists))));
    rows.push({ platform: 'Poki', name: g.name, genre: cats[0]?.[0].slice(4) || '', group: (() => { const a = group(cats.map(([k]) => k.slice(4)).join(' ')); return a !== 'Other' ? a : group(Object.keys(g.lists).filter((k) => k.startsWith('cat:')).map((k) => k.slice(4)).join(' ')); })(), metric: w, released: '',
      age: null, mp: g.lists['cat:multiplayer'] || g.lists['cat:two-player'] ? 'yes' : 'no', by: g.dev, url: `https://poki.com/en/g/${g.slug}` });
  }
  platforms.push({ platform: 'Poki', games: po.poki.length, metric: 'rank weight (Poki shows no play counts)', source: 'Poki home page order and 20 category pages; weight = 1000 / rank', at: po.at });
}

// ---- Y8: metric = plays; "new" = on Y8's New list
const y8 = read('data/y8.json');
const Y8_SKIP = /^(1 player|2 players|html5|mobile|touchscreen|android game|ipad|iphone|3d|2d|cartoon|mouse skill|webgl|unity3d|gamepad support|keyboard|kids|girl|boy|retro|pixel|cute|funny|flash|achievements|high score|y8 account|leaderboard|ruffle|for girls)$/i;
if (y8) {
  for (const g of y8.games) {
    if (!g.plays) continue;
    const labels = (g.labels || []).filter((l) => !Y8_SKIP.test(l.trim()));
    rows.push({ platform: 'Y8', name: g.name, genre: g.genre || labels.slice(0, 2).join(' · '), group: (() => { const a = group(g.genre || ''); return a !== 'Other' ? a : group(labels.join(' ')); })(),
      metric: g.plays, released: '', age: g.lists.new ? 90 : 400, mp: (g.labels || []).some((l) => /multiplayer|2 players|\.io/i.test(l)) ? 'yes' : 'no', by: '',
      url: `https://www.y8.com/games/${g.slug}`, rating: g.rating, ratings: g.ratings, likes: g.likes, lists: g.lists });
  }
  platforms.push({ platform: 'Y8', games: y8.games.length, metric: 'total plays', source: "Y8's Popular, New and Multiplayer lists; plays, rating and likes from each game's page", at: y8.at });
}

// ---- Playgama: metric = total plays; "new" = created in the last 6 months
const pg = read('data/playgama.json');
if (pg) {
  for (const g of pg.games) {
    if (!g.plays) continue;
    const tags = (g.tags || []).map((t) => t.replace(/-games?$/, '').replace(/-/g, ' '));
    const genre = [g.main, ...tags.filter((t) => !/^(1 player|2d|3d|casual|cute|borwser|browser|kids|girls|boys|html5|mobile|pc|free|online|keyboard|mouse)/i.test(t))].filter(Boolean).slice(0, 2).join(' · ').replace(/[-_]/g, ' ');
    rows.push({ platform: 'Playgama', name: g.name, genre, group: (() => { const a = group(g.main || ''); return a !== 'Other' ? a : group(tags.join(' ')); })(),
      metric: g.plays, released: (g.created || '').slice(0, 10), age: g.created ? ageDays(g.created) : null,
      mp: tags.some((t) => /multiplayer|2 player|two player|\bio\b|pvp|^online multiplayer/i.test(t)) ? 'yes' : 'no', by: typeof g.dev === 'string' ? g.dev : '',
      url: `https://playgama.com/game/${g.hru}`, rating: g.rating, ratings: g.ratings, likes: g.likes, players7d: g.players7d, lists: g.lists });
  }
  platforms.push({ platform: 'Playgama', games: pg.games.length, metric: 'total plays', source: "Playgama's Top, Trending, Fastest-growing and New lists; plays, likes, rating and 7-day players from each game's info", at: pg.at });
}

// ---- PlayDrop: metric = plays; "new" = published in the last 6 months (the whole site is younger than that)
const pd = read('data/playdrop.json');
if (pd) {
  for (const g of pd.games) {
    if (!g.plays) continue;
    const genre = [...(g.genres || []), ...(g.gameplay || [])].slice(0, 2).join(' · ');
    rows.push({ platform: 'PlayDrop', name: g.name, genre, group: (() => { const a = group((g.genres || []).join(' ')); return a !== 'Other' ? a : group((g.gameplay || []).join(' ')); })(),
      metric: g.plays, released: (g.published || '').slice(0, 10), age: g.published ? ageDays(g.published) : null, mp: g.mp ? 'yes' : 'no', by: g.slug.split('/')[0],
      url: `https://www.playdrop.ai/${g.slug}`, likes: g.likes, dislikes: g.dislikes, views: g.views, lists: g.lists });
  }
  platforms.push({ platform: 'PlayDrop', games: pd.games.length, metric: 'plays', source: "PlayDrop's Top, Liked and New game lists; plays, views and likes from each game's page", at: pd.at });
}

// ---- Steam: metric = reviews, games released in the collection window
const rel = read('data/steam-releases.json'), tagNames = read('data/steam-tags.json'), det = read('data/steam-details.json') || {};
if (rel && tagNames) {
  const name = Object.fromEntries(tagNames.map((t) => [t.tagid, t.name]));
  const SKIP = /indie|singleplayer|casual|^action$|^adventure$|2d|3d|early access|free to play|soundtrack|atmospheric|colorful|cute|funny|pixel|anime|first-person|third person|multiplayer|co-op|online/i;
  let n = 0;
  for (const g of rel.games) {
    if (!g.reviews) continue;
    const t = g.tags.map((x) => name[x]).filter(Boolean);
    if (t.some((x) => /hentai|nsfw|sexual|nudity/i.test(x))) continue;
    n++;
    const cats = det[g.appid]?.store?.cats;
    rows.push({ platform: 'Steam', name: g.name, genre: t.filter((x) => !SKIP.test(x)).slice(0, 3).join(' · '), group: group(t.filter((x) => !SKIP.test(x)).slice(0, 4).join(' ')),
      metric: g.reviews, released: g.ts ? new Date(g.ts).toISOString().slice(0, 10) : '', age: g.ts ? ageDays(g.ts) : null,
      mp: cats ? (cats.some((c) => /Online PvP|Online Co-op|Multi-player|MMO/i.test(c)) ? 'yes' : 'no') : '', by: (det[g.appid]?.store?.devs || []).join(' / '),
      url: `https://store.steampowered.com/app/${g.appid}` });
  }
  platforms.push({ platform: 'Steam', games: n, metric: 'reviews', source: `Every Steam game released in the last ${rel.days || 365} days with at least one review (store search + SteamSpy)`, at: new Date(rel.at || NOW).toISOString() });
}

const noNew = (p) => p.platform === 'Poki' || (p.platform === 'Steam' && (read('data/steam-releases.json')?.days || 365) <= NEW_DAYS);
// ---- genres: each group's share of each platform's players, and how much of it new games take
const out = [];
for (const p of platforms) {
  const pr = rows.filter((r) => r.platform === p.platform);
  const total = pr.reduce((s, r) => s + r.metric, 0) || 1;
  const byG = new Map();
  for (const r of pr) { const e = byG.get(r.group) || []; e.push(r); byG.set(r.group, e); }
  for (const [g, rs] of byG) {
    const m = rs.reduce((s, r) => s + r.metric, 0);
    const nw = rs.filter((r) => r.age != null && r.age <= NEW_DAYS);
    const nm = nw.reduce((s, r) => s + r.metric, 0);
    const withH = rs.filter((r) => r.now7 && r.ago30);
    const g30 = withH.length >= 3 ? Math.round(100 * (withH.reduce((s, r) => s + r.now7, 0) / withH.reduce((s, r) => s + r.ago30, 0) - 1)) : '';
    const mp = rs.filter((r) => r.mp === 'yes').length, known = rs.filter((r) => r.mp === 'yes' || r.mp === 'no').length;
    out.push({ platform: p.platform, group: g, games: rs.length, metric_total: m, share_pct: +(100 * m / total).toFixed(1),
      // "new" means nothing on Poki (no dates) or on Steam when the whole window is shorter than NEW_DAYS
      new_games: noNew(p) ? '' : nw.length, new_share_pct: noNew(p) ? '' : +(100 * nm / (m || 1)).toFixed(1),
      growth_30d_pct: g30, multiplayer_pct: known && p.platform !== 'Roblox' ? Math.round(100 * mp / known) : '',
      top_games: [...rs].sort((a, b) => b.metric - a.metric).slice(0, 3).map((r) => r.name).join(' · ') });
  }
}
out.sort((a, b) => a.platform.localeCompare(b.platform) || b.share_pct - a.share_pct);
writeFileSync('out/genres.csv', csv(out, ['platform', 'group', 'games', 'metric_total', 'share_pct', 'new_games', 'new_share_pct', 'growth_30d_pct', 'multiplayer_pct', 'top_games']));

// ---- rising: new and already big (per day since release), or growing fast on Roblox
const rising = [];
for (const p of platforms) {
  if (!['Roblox', 'App Store', 'Google Play', 'Steam'].includes(p.platform)) continue;
  const pr = rows.filter((r) => r.platform === p.platform);
  let pick;
  if (p.platform === 'CrazyGames') pick = pr.filter((r) => r.age <= NEW_DAYS).sort((a, b) => b.metric - a.metric).slice(0, 40);
  else {
    const fresh = pr.filter((r) => r.age != null && r.age <= NEW_DAYS).map((r) => ({ ...r, per_day: r.metric / r.age }));
    pick = fresh.sort((a, b) => b.per_day - a.per_day).slice(0, 40);
    if (p.platform === 'Roblox') {
      const growers = pr.filter((r) => r.growth30 >= 50 && r.now7 >= 2000 && !pick.some((x) => x.url === r.url)).sort((a, b) => b.growth30 - a.growth30).slice(0, 25);
      pick = pick.concat(growers);
    }
  }
  for (const r of pick) rising.push({ platform: p.platform, name: r.name, genre: r.genre, group: r.group, released: r.released, age_days: r.age ?? '',
    metric: r.metric, metric_label: p.metric.split(' (')[0], per_day: r.per_day ? Math.round(r.per_day) : '', growth_30d_pct: r.growth30 ?? '',
    growth_90d_pct: r.growth90 ?? '', multiplayer: r.mp, by: r.by || '', url: r.url });
}
writeFileSync('out/rising.csv', csv(rising, ['platform', 'name', 'genre', 'group', 'released', 'age_days', 'metric', 'metric_label', 'per_day', 'growth_30d_pct', 'growth_90d_pct', 'multiplayer', 'by', 'url']));
// ---- web portals: every game read on the web sites, with what each site shows
// every platform that isn't a store is a web site (a new collector only needs its block above)
const STORES = ['Roblox', 'App Store', 'Google Play', 'Steam'];
const WEB = platforms.map((p) => p.platform).filter((p) => !STORES.includes(p));
const web = [];
for (const site of WEB) {
  const pr = rows.filter((r) => r.platform === site).sort((a, b) => b.metric - a.metric);
  pr.forEach((r, i) => {
    const newList = r.is_new != null ? r.is_new : site === 'Y8' ? !!r.lists?.new : site === 'CrazyGames' ? Object.keys(r.lists || {}).some((k) => /^new|^updated/.test(k))
      : site === 'Poki' ? false : (r.age != null && r.age <= 60);
    web.push({ site, rank: i + 1, name: r.name, genre: r.genre, group: r.group, plays: site === 'Poki' ? '' : r.metric,
      rating: r.rating_text != null ? r.rating_text : site === 'Y8' ? (r.rating != null ? `${r.rating}/10 (${r.ratings ?? 0})` : '') : site === 'CrazyGames' && r.like_pct !== '' ? `${r.like_pct}% liked`
        : site === 'Playgama' && r.rating != null ? `${r.rating}/5 (${r.ratings ?? 0})` : site === 'PlayDrop' && (r.likes || r.dislikes) ? `${Math.round(100 * r.likes / (r.likes + r.dislikes))}% liked` : '',
      likes: r.likes ?? '', multiplayer: r.mp, is_new: newList ? 'yes' : 'no', site_rank: site === 'Poki' ? Math.round(1000 / r.metric) : '', url: r.url });
  });
}
writeFileSync('out/web.csv', csv(web, ['site', 'rank', 'name', 'genre', 'group', 'plays', 'rating', 'likes', 'multiplayer', 'is_new', 'site_rank', 'url']));

writeFileSync('out/platforms.csv', csv(platforms, ['platform', 'games', 'metric', 'source', 'at']));
console.log(platforms.map((p) => `${p.platform} ${p.games}`).join(' | '), '| rising', rising.length);
// quick look: share by group per platform
const groups = [...new Set(out.map((r) => r.group))];
console.log(['group', ...platforms.map((p) => p.platform)].join('\t'));
for (const g of groups) console.log([g.padEnd(26), ...platforms.map((p) => out.find((r) => r.platform === p.platform && r.group === g)?.share_pct ?? '-')].join('\t'));

// ---- Roblox deep-dive: top 20 styles (Roblox's own genre_l2) and every game read
if (rb) {
  const rr = rows.filter((r) => r.platform === 'Roblox');
  const total = rr.reduce((s, r) => s + r.metric, 0) || 1;
  const by = new Map();
  for (const r of rr) { const k = r.genre || 'Unlabeled'; (by.get(k) || by.set(k, []).get(k)).push(r); }
  const styles = [...by].map(([style, rs]) => {
    const m = rs.reduce((s, r) => s + r.metric, 0);
    const nw = rs.filter((r) => r.age != null && r.age <= NEW_DAYS).reduce((s, r) => s + r.metric, 0);
    const h = rs.filter((r) => r.now7 && r.ago30);
    const top = [...rs].sort((a, b) => b.metric - a.metric).slice(0, 3);
    return { style, group: rs[0].group, games: rs.length, players_now: m, share_pct: +(100 * m / total).toFixed(1),
      growth_30d_pct: h.length >= 2 ? Math.round(100 * (h.reduce((s, r) => s + r.now7, 0) / h.reduce((s, r) => s + r.ago30, 0) - 1)) : '',
      new_share_pct: +(100 * nw / (m || 1)).toFixed(1), top_games: top.map((r) => r.name).join(' · '),
      top_json: JSON.stringify(top.map((r) => ({ name: r.name, url: r.url, players: r.metric }))) };
  }).filter((s) => s.style !== 'Unlabeled').sort((a, b) => b.players_now - a.players_now).slice(0, 20).map((s, i) => ({ rank: i + 1, ...s }));
  writeFileSync('out/roblox_styles.csv', csv(styles, ['rank', 'style', 'group', 'games', 'players_now', 'share_pct', 'growth_30d_pct', 'new_share_pct', 'top_games', 'top_json']));
  const games = rb.games.map((g) => { const r = rr.find((x) => x.url.endsWith('/' + g.rootPlaceId)); return {
    name: g.name, style: g.genre_l2 || g.genre_l1 || '', players_now: g.playing || 0, visits: g.visits || 0, created: g.created?.slice(0, 10) || '',
    growth_30d_pct: r?.growth30 ?? '', growth_90d_pct: r?.growth90 ?? '', like_pct: g.up + g.down ? Math.round(100 * g.up / (g.up + g.down)) : '',
    max_players: g.maxPlayers || '', creator: g.creator || '', url: `https://www.roblox.com/games/${g.rootPlaceId}` }; })
    .sort((a, b) => b.players_now - a.players_now);
  writeFileSync('out/roblox_games.csv', csv(games, ['name', 'style', 'players_now', 'visits', 'created', 'growth_30d_pct', 'growth_90d_pct', 'like_pct', 'max_players', 'creator', 'url']));
  console.log('roblox styles', styles.map((s) => `${s.style} ${s.share_pct}% ${s.growth_30d_pct}`).join(' | '));
}
