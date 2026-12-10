// Pass 3: turn releases + details into the dashboard's files.
// Usage: node steam/analyze.mjs [minReviews=500]
//   → out/hits.csv     one row per breakout game
//   → out/tags.csv     per genre/mechanic tag: releases, hits, hit rate, median reviews
//   → out/combos.csv   per pair of genre/mechanic tags (≥ 40 releases): the same
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';

const MIN = Number(process.argv[2] || 500);
const BOXLEITER = 30;      // copies sold per review (low end of the usual 30–60)
const NET = 0.65;          // discounts, regional prices, refunds
const rel = JSON.parse(readFileSync('data/steam-releases.json', 'utf8'));
const det = existsSync('data/steam-details.json') ? JSON.parse(readFileSync('data/steam-details.json', 'utf8')) : {};
const tagNames = JSON.parse(readFileSync('data/steam-tags.json', 'utf8'));
const name = Object.fromEntries(tagNames.map((t) => [t.tagid, t.name]));

// tags that say little about what you build (audience, mood, art, store meta)
const GENERIC = new Set(['Indie', 'Singleplayer', 'Casual', 'Action', 'Adventure', '2D', '3D', 'Early Access', 'Free to Play',
  'Great Soundtrack', 'Atmospheric', 'Colorful', 'Cute', 'Stylized', 'Funny', 'Difficult', 'Story Rich', 'Fantasy', 'Sci-fi',
  'Cartoony', 'Pixel Graphics', 'Anime', 'Realistic', 'First-Person', 'Third Person', 'Top-Down', 'Family Friendly', 'Relaxing',
  'Retro', 'Minimalist', 'Hand-drawn', 'Cartoon', 'Dark', 'Violent', 'Gore', 'Sexual Content', 'Nudity', 'Mature', 'Female Protagonist',
  'Multiplayer', 'Controller', 'Steam Achievements', 'Full controller support', 'Exploration', 'Comedy', 'Immersive Sim', 'Character Customization',
  'Psychological Horror', 'Mystery', 'Lore-Rich', 'Choices Matter', 'Multiple Endings', 'Old School', '2.5D', 'Isometric', 'Beautiful',
  'Wholesome', 'Emotional', 'Dark Fantasy', 'Medieval', 'Space', 'Post-apocalyptic', 'Nature', 'Cozy', 'Abstract', 'Surreal', 'Cyberpunk',
  'Short', 'Replay Value', 'Score Attack', 'Addictive', 'Masterpiece', 'Classic', 'Cinematic', 'Dark Humor', 'Memes', 'Experimental',
  'Inventory Management', 'Indie', 'Utilities', 'Software', 'Design & Illustration', 'Animation & Modeling', 'Free to Play', 'Massively Multiplayer',
  'Hentai', 'NSFW', 'Dating Sim', 'Simulation', 'Strategy', 'RPG', 'Puzzle', 'Sports', 'Racing']);
// keep the big genre words for the tag table, drop them from pairs
const BROAD = new Set(['Simulation', 'Strategy', 'RPG', 'Puzzle', 'Sports', 'Racing', 'Multiplayer', 'Massively Multiplayer', 'Free to Play']);
const NSFW = new Set(['Hentai', 'NSFW', 'Sexual Content', 'Nudity']);

const games = rel.games
  .map((g) => ({ ...g, tagNames: g.tags.map((t) => name[t]).filter(Boolean) }))
  .filter((g) => !g.tagNames.some((t) => NSFW.has(t)));
const median = (a) => { if (!a.length) return 0; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const v = r[c] ?? ''; const s = String(v); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(','))].join('\n') + '\n';
const BIG = /(devolver|annapurna|thq|bandai|ubisoft|electronic arts|sega|square enix|krafton|tencent|netease|playstack|raw fury|team17|kepler|505 games|paradox|focus|nacon|plaion|curve|tinybuild|humble|hooded horse|xbox|microsoft|sony|playstation|capcom|konami|bethesda|warner|2k|activision|riot|nexon|hypergryph|mihoyo|hoyoverse|level-5|koei|sega|atlus|spike chunsoft|nintendo|amazon|epic games|valve)/i;

// ---- hits
const hits = games.filter((g) => g.reviews >= MIN).map((g) => {
  const s = det[g.appid]?.store || {};
  const p = det[g.appid]?.spy || {};
  const price = s.initial ?? g.price;
  const devs = (s.devs || []).join(' / '), pubs = (s.pubs || []).join(' / ');
  const self = !pubs || pubs === devs || (s.pubs || []).some((x) => (s.devs || []).includes(x));
  const mp = (s.cats || []).some((c) => /Online PvP|Online Co-op|Multi-player|MMO|Cross-Platform Multiplayer/i.test(c));
  return {
    appid: g.appid, name: g.name, released: g.ts ? new Date(g.ts).toISOString().slice(0, 10) : g.released,
    reviews: g.reviews, positive_pct: g.pct, price: price ?? '',
    est_revenue: Math.round(g.reviews * BOXLEITER * (price || 0) * NET),
    developer: devs, publisher: pubs, team: !s.devs ? 'unknown' : self ? 'self-published' : BIG.test(pubs) ? 'big publisher' : 'publisher',
    multiplayer: !s.cats ? 'unknown' : mp ? 'yes' : 'no', median_playtime_min: p.median ?? '', ccu: p.ccu ?? '',
    tags: g.tagNames.filter((t) => !GENERIC.has(t) || BROAD.has(t)).slice(0, 5).join(' · '),
    blurb: s.short || '', url: `https://store.steampowered.com/app/${g.appid}`,
  };
}).sort((a, b) => b.reviews - a.reviews);

// ---- tags + pairs
function stats(key) {
  const m = new Map();
  for (const g of games) for (const k of key(g)) {
    const e = m.get(k) || { n: 0, hits: 0, hitRev: [], hitRevenue: 0 };
    e.n++; if (g.reviews >= MIN) { e.hits++; e.hitRev.push(g.reviews); e.hitRevenue += g.reviews * BOXLEITER * (g.price || 0) * NET; }
    m.set(k, e);
  }
  return m;
}
const mech = (g) => g.tagNames.filter((t) => !GENERIC.has(t) || BROAD.has(t));
// pairs and tags need enough releases to mean anything; 40 for a full year (~30k games), fewer for a short window
const MIN_N = Math.max(12, Math.round(40 * games.length / 30000));
const overall = games.filter((g) => g.reviews >= MIN).length / games.length;
const tagRows = [...stats(mech)].filter(([, e]) => e.n >= MIN_N).map(([tag, e]) => ({
  tag, releases: e.n, hits: e.hits, hit_rate_pct: +(100 * e.hits / e.n).toFixed(2),
  vs_average: +((e.hits / e.n) / overall).toFixed(2), median_hit_reviews: median(e.hitRev),
  hit_revenue: Math.round(e.hitRevenue), broad: BROAD.has(tag) ? 'yes' : 'no',
})).sort((a, b) => b.hit_rate_pct - a.hit_rate_pct);

const pairs = (g) => { const t = mech(g).filter((x) => !BROAD.has(x)).slice(0, 6); const o = []; for (let i = 0; i < t.length; i++) for (let j = i + 1; j < t.length; j++) o.push([t[i], t[j]].sort().join(' + ')); return o; };
const comboRows = [...stats(pairs)].filter(([, e]) => e.n >= MIN_N && e.hits >= 3).map(([combo, e]) => ({
  combo, releases: e.n, hits: e.hits, hit_rate_pct: +(100 * e.hits / e.n).toFixed(2),
  vs_average: +((e.hits / e.n) / overall).toFixed(2), median_hit_reviews: median(e.hitRev), hit_revenue: Math.round(e.hitRevenue),
})).sort((a, b) => b.hit_rate_pct - a.hit_rate_pct);

mkdirSync('out', { recursive: true });
writeFileSync('out/hits.csv', csv(hits, Object.keys(hits[0])));
writeFileSync('out/tags.csv', csv(tagRows, Object.keys(tagRows[0])));
writeFileSync('out/combos.csv', csv(comboRows, Object.keys(comboRows[0])));
const summary = {
  collected_at: rel.at, window_days: rel.days, releases: games.length, hits: hits.length,
  hit_rate_pct: +(100 * overall).toFixed(2), min_reviews: MIN, min_releases: MIN_N,
  self_published_hits: hits.filter((h) => h.team === 'self-published').length,
};
writeFileSync('out/summary.csv', csv([summary], Object.keys(summary)));
console.log({ releases: games.length, hits: hits.length, tags: tagRows.length, combos: comboRows.length, overall });
