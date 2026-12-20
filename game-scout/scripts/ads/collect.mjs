// The Ads section: TikTok's top game ads, and how much the top mobile games advertise on Meta and Google.
// Usage (from the workspace, after mobile/build.mjs): node "$S/ads/collect.mjs" [games=30] [countries=11]
//   → data/ads.json (raw), out/img/ads/ (each ad's cover or poster picture: the ad sites' links expire within hours)
//   → out/ads_tiktok.csv  one row per TikTok top game ad (countries × 4 sorts × 3 objectives, page 1 each)
//   → out/ads_games.csv   one row per top mobile game: Meta ads running now, Google ad count, TikTok top ads
// Reads out/ios_games.csv and out/android_games.csv. TikTok and Meta need Playwright (optional, see ads/lib.mjs);
// without it only the Google numbers are read. One request at a time, with pauses: don't parallelize.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { tiktokTop, tiktokDetail, adsFor, googlePatient, closeBrowser, sameName, shortName, metaLink, hasBrowser, keep, BROWSER_HINT } from './lib.mjs';
googlePatient(true); // a long run: wait out Google's rate limit instead of skipping it

const N = Number(process.argv[2] || 30);
const COUNTRIES = ['US', 'PH', 'GB', 'CA', 'AU', 'DE', 'FR', 'JP', 'KR', 'BR', 'IN'].slice(0, Number(process.argv[3]) || 11);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => { const s = String(r[c] ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; }).join(','))].join('\n') + '\n';
const readCsv = (f) => {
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

const ios = readCsv('out/ios_games.csv'), android = readCsv('out/android_games.csv');
if (!ios.length && !android.length) { console.error('No out/ios_games.csv or out/android_games.csv: run the mobile steps first (run.mjs --only mobile).'); process.exit(1); }
const browser = await hasBrowser();
let metaEmpty = 0;
if (!browser) console.log(`No headless browser: reading Google only. ${BROWSER_HINT}`);

// ---- TikTok top game ads
let top = [];
if (browser) {
  console.log(`TikTok Creative Center (${COUNTRIES.join(' ')})…`);
  top = await tiktokTop({ countries: COUNTRIES, log: (s) => console.log(' ', s) });
  console.log('unique TikTok ads', top.length);
  for (const a of top) {
    try { const d = await tiktokDetail(a.id); a.comments = d.comments; a.countries = d.countries; a.landing = d.landing; if (d.cover) a.cover = d.cover; } catch (e) { console.log('detail', a.id, e.message); }
    a.cover_local = await keep(a.cover, `tt-${a.id}.jpg`);
    await sleep(1200);
  }
}
// which chart game an ad is for
const chartGames = [...ios.map((g) => ({ ...g, store: 'iOS' })), ...android.map((g) => ({ ...g, store: 'Android' }))];
for (const a of top) { const g = chartGames.find((x) => sameName(a.brand, shortName(x.name))); a.game = g ? g.name : ''; a.game_url = g ? g.url : ''; a.group = g ? g.group : ''; }

// ---- the top mobile games: top grossing on each store, then the new games highest on the charts
const byName = new Map();
const add = (g, store) => {
  const k = shortName(g.name).toLowerCase();
  const x = byName.get(k) || { name: g.name, dev: g.dev, group: g.group, stores: new Set(), ios_grossing: '', android_grossing: '', is_new: g.is_new, url: g.url };
  x.stores.add(store); if (store === 'iOS') x.ios_grossing = g.top_grossing; else x.android_grossing = g.top_grossing; byName.set(k, x);
};
const pick = (rows, store, n) => rows.filter((g) => g.top_grossing).sort((a, b) => a.top_grossing - b.top_grossing).slice(0, n).forEach((g) => add(g, store));
pick(ios, 'iOS', Math.ceil(N / 2)); pick(android, 'Android', Math.ceil(N / 2));
for (const [rows, store] of [[ios, 'iOS'], [android, 'Android']]) rows.filter((g) => g.is_new === 'yes' && (g.top_free || g.top_grossing)).sort((a, b) => (Number(a.top_free) || 999) - (Number(b.top_free) || 999)).slice(0, Math.max(1, Math.round(N / 6))).forEach((g) => add(g, store));
const games = [...byName.values()];
console.log('games to look up', games.length);
// the last run's numbers, kept for a game Meta answers with no ads (it does that now and then when limiting this computer)
let last = {};
try { for (const g of JSON.parse(readFileSync('data/ads.json', 'utf8')).games || []) last[g.name] = g; } catch {}
for (const [gi, g] of games.entries()) {
  if (gi) await sleep(20000); // Meta limits a computer that asks too fast (see ads/lib.mjs metaSearch)
  const t0 = Date.now();
  const r = await adsFor({ name: g.name, dev: g.dev }, { tiktokAds: top, browser, details: false, reach: 15 });
  // Meta answers every search with "No ads match" when it is limiting this computer; top-grossing games always advertise,
  // so 3 in a row with nothing means that: stop without saving rather than write zeros
  metaEmpty = browser && r.meta && !r.meta.total ? metaEmpty + 1 : 0;
  if (metaEmpty >= 3) { console.error(`Meta returned no ads for 3 games in a row (last: ${g.name}): it is limiting this computer. Nothing saved; try again in an hour or two.`); process.exit(2); }
  g.meta = r.meta; g.google = r.google; g.tt = r.tiktok.length; g.errors = r.errors.filter((e) => !/skipped/.test(e));
  if (r.meta && !r.meta.total && last[g.name]?.meta?.total) { g.meta = last[g.name].meta; g.samples = last[g.name].samples || []; g.errors.push('Meta: answered no ads this time; last run\'s numbers kept'); console.log(`  ${g.name}: Meta answered no ads; kept the last numbers`); continue; }
  g.samples = []; // its most reached Meta ads first
  for (const a of (r.meta?.ads || []).slice(0, 4)) g.samples.push({ id: a.id, days: a.days, started: a.started, text: a.text.slice(0, 120), reach: a.reach?.total || 0, img: await keep(a.poster, `meta-${a.id}.jpg`), link: a.link });
  console.log(`  ${g.name}: Meta ${r.meta ? `${r.meta.ads.length} of ${r.meta.total}` : '-'}, Google ${r.google?.ads_max ?? '?'}, TikTok ${browser ? g.tt : '-'} (${((Date.now() - t0) / 1000).toFixed(0)}s)${g.errors.length ? ' ' + g.errors.join('; ') : ''}`);
  await sleep(1500);
}
await closeBrowser();

const at = new Date().toISOString();
writeFileSync('data/ads.json', JSON.stringify({ at, browser, tiktok: top, games: games.map((g) => ({ ...g, stores: [...g.stores] })) }));
if (browser) writeFileSync('out/ads_tiktok.csv', csv(top.sort((a, b) => (b.likes || 0) - (a.likes || 0)).map((a) => ({ ...a, seen_in: a.seen_in.join(' '), lists: a.lists.join(' '), countries: (a.countries || []).length || '', ctr_pct: a.ctr != null ? Math.round(a.ctr * 100) : '', cover: a.cover_local })),
  ['id', 'brand', 'title', 'game', 'game_url', 'group', 'likes', 'comments', 'ctr_pct', 'budget', 'objective', 'seconds', 'seen_in', 'countries', 'lists', 'best_pos', 'cover', 'link']));
writeFileSync('out/ads_games.csv', csv(games.map((g) => ({
  name: g.name, dev: g.dev, group: g.group, stores: [...g.stores].join(' '), ios_grossing: g.ios_grossing, android_grossing: g.android_grossing, is_new: g.is_new, url: g.url,
  meta_ads: g.meta ? g.meta.ads.length : '', meta_phrase_total: g.meta?.total ?? '', meta_oldest_days: g.meta?.oldest_days ?? '', meta_new_30d: g.meta?.new_30d ?? '',
  meta_link: g.meta?.link || metaLink(shortName(g.name)),
  // reach: people who saw the game's Meta ads in the EU, UK and Brazil (the only public reach), its best ad, and who they were
  meta_reach: g.meta?.reach ? g.meta.reach.total : '', meta_reach_ads: g.meta?.reach?.ads ?? '', meta_top_reach: g.meta?.reach?.top ?? '', meta_top_reach_day: g.meta?.reach?.top_per_day ?? '',
  meta_women_pct: g.meta?.reach?.audience?.female_pct ?? '', meta_ages: (g.meta?.reach?.audience?.ages || []).map((x) => x.age).join(' '), meta_countries: (g.meta?.reach?.audience?.countries || []).join(' '), google_advertiser: g.google?.name || '', google_ads: g.google?.ads_max ? `${g.google.ads_min}–${g.google.ads_max}` : '',
  google_ads_max: g.google?.ads_max || '', google_last: g.google?.ads?.[0]?.last || '', google_video_pct: g.google?.ads?.length ? Math.round(100 * g.google.ads.filter((a) => a.format === 'video').length / g.google.ads.length) : '',
  google_link: g.google?.link || '', tiktok_top_ads: browser ? g.tt : '', samples_json: JSON.stringify(g.samples), at,
})), ['name', 'dev', 'group', 'stores', 'ios_grossing', 'android_grossing', 'is_new', 'url', 'meta_ads', 'meta_phrase_total', 'meta_oldest_days', 'meta_new_30d', 'meta_link', 'meta_reach', 'meta_reach_ads', 'meta_top_reach', 'meta_top_reach_day', 'meta_women_pct', 'meta_ages', 'meta_countries',
  'google_advertiser', 'google_ads', 'google_ads_max', 'google_last', 'google_video_pct', 'google_link', 'tiktok_top_ads', 'samples_json', 'at']));
console.log(`saved ${browser ? `${top.length} TikTok ads, ` : 'Google only (no browser), '}${games.length} games`);
