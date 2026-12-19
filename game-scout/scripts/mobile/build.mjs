// The App Store and Google Play sections: every game on the charts with its numbers, and one row per
// game category. Chart moves compare with the snapshot from about a week ago (data/snapshots).
// Usage: node mobile/build.mjs
//   → out/ios_games.csv, out/android_games.csv     one row per game on any chart
//   → out/ios_kinds.csv, out/android_kinds.csv     one row per game category
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { group } from '../shared/groups.mjs';

const NOW = Date.now(), DAY = 864e5, NEW_DAYS = 180;
const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : null);
const when = (d) => { const t = typeof d === 'number' ? (d < 1e12 ? d * 1000 : d) : Date.parse(d); return Number.isFinite(t) ? t : null; };
const ageDays = (d) => { const t = when(d); return t ? Math.max(1, Math.round((NOW - t) / DAY)) : null; };
const iso = (d) => { const t = when(d); return t ? new Date(t).toISOString().slice(0, 10) : ''; };
const median = (xs) => { const s = xs.filter((x) => x != null).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : null; };
const csv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const s = String(r[c] ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(','))].join('\n') + '\n';
const CHART = { free: 'Top free', paid: 'Top paid', grossing: 'Top grossing' };
const APPLE_NAMES = { 7001: 'Action', 7002: 'Adventure', 7003: 'Casual', 7004: 'Board', 7005: 'Card', 7006: 'Casino', 7007: 'Dice', 7008: 'Educational', 7009: 'Family',
  7011: 'Music', 7012: 'Puzzle', 7013: 'Racing', 7014: 'Role Playing', 7015: 'Simulation', 7016: 'Sports', 7017: 'Strategy', 7018: 'Trivia', 7019: 'Word' };
const playName = (c) => { const s = c.replace(/^GAME_/, '').toLowerCase().replace(/_/g, ' '); return s[0].toUpperCase() + s.slice(1); };

function build({ store, file, all, catName, out }) {
  const cur = read(`data/${file}.json`);
  if (!cur) { console.log(`no data/${file}.json, skipped ${store}`); return; }
  // games only: drop charts that are not game charts (older App Store reads kept 7010, which lists all apps) and apps that are not games
  const gameKey = (k) => store !== 'ios' || k.endsWith(':' + all) || / in /.test(cur.catNames?.[k.split(':')[1]] || ' in ');
  for (const a of cur.apps) a.ranks = Object.fromEntries(Object.entries(a.ranks || {}).filter(([k]) => gameKey(k)));
  cur.apps = cur.apps.filter((a) => !a.genre || store !== 'ios' || a.genre === 'Games');
  const today = cur.at.slice(0, 10);
  // earlier runs, oldest first
  const snaps = existsSync('data/snapshots') ? readdirSync('data/snapshots').map((f) => new RegExp(`^${file}-(\\d{4}-\\d{2}-\\d{2})\\.json$`).exec(f)).filter(Boolean)
    .map((m) => m[1]).filter((d) => d < today).sort() : [];
  const weekAgo = new Date(Date.parse(today) - 6 * DAY).toISOString().slice(0, 10);
  const baseDate = snaps.filter((d) => d <= weekAgo).pop() || snaps[0] || null;
  const base = baseDate ? read(`data/snapshots/${file}-${baseDate}.json`) : null;
  const baseRanks = new Map((base?.apps || []).map((a) => [a.id, a.ranks || {}]));
  const covered = new Set((base?.apps || []).flatMap((a) => Object.keys(a.ranks || {})));
  const firstSeen = new Map();
  for (const d of snaps) for (const a of read(`data/snapshots/${file}-${d}.json`)?.apps || []) if (!firstSeen.has(a.id)) firstSeen.set(a.id, d);
  const label = (k) => { const [ch, c] = k.split(':'); return `${CHART[ch]} · ${c === all ? 'all games' : catName(c, cur)}`; };
  const countries = cur.countries || [];

  const games = cur.apps.filter((a) => Object.keys(a.ranks || {}).length).map((a) => {
    const ks = Object.entries(a.ranks).sort((x, y) => x[1] - y[1] || (x[0].endsWith(':' + all) ? -1 : 1));
    const catKeys = ks.filter(([k]) => !k.endsWith(':' + all));
    // the chart a game is shown on: its best all-games chart if any, else its best category chart; moves need the same chart a week ago
    const allKey = ks.find(([k]) => k.endsWith(':' + all));
    const main = allKey && (!base || covered.has(allKey[0])) ? allKey : catKeys[0] || allKey;
    const was = baseRanks.get(a.id);
    const move = base && covered.has(main[0]) ? (was?.[main[0]] ? was[main[0]] - main[1] : null) : null;
    const isNew = !!base && !was && Object.keys(a.ranks).some((k) => covered.has(k));
    const cat = catKeys[0] ? catName(catKeys[0][0].split(':')[1], cur) : a.genre || '';
    const age = ageDays(a.released);
    const metric = store === 'ios' ? a.ratings : a.installs;
    const abroad = Object.entries(a.intl || {}).filter(([, v]) => v.free || v.grossing);
    return {
      id: a.id, name: a.name, dev: a.dev || '', category: cat, group: group(`${cat} ${(a.genres || []).join(' ')} ${a.genre || ''}`),
      chart: label(main[0]), rank: main[1], move: move ?? '', new_on_charts: base ? (isNew ? 'yes' : 'no') : '',
      top_free: a.ranks[`free:${all}`] || '', top_grossing: a.ranks[`grossing:${all}`] || '', top_paid: a.ranks[`paid:${all}`] || '',
      charts: Object.keys(a.ranks).length, countries: abroad.length, countries_list: abroad.map(([c]) => c).join(' '),
      rating: a.rating ?? a.score ?? '', ratings: a.ratings ?? '', installs: a.installs ?? '', installs_label: a.installsLabel || '',
      per_day: metric && age ? Math.round(metric / age) : '', released: iso(a.released), age_days: age ?? '', is_new: age != null && age <= NEW_DAYS ? 'yes' : 'no',
      updated: iso(a.updated), days_since_update: ageDays(a.updated) ?? '', first_seen: firstSeen.get(a.id) || today,
      price: a.price ?? '', iap: store === 'ios' ? (a.iap?.length ? 'yes' : '') : a.iap == null ? '' : a.iap ? 'yes' : 'no',
      iap_detail: store === 'ios' ? (a.iap || []).slice(0, 6).map(([n, p]) => `${n} ${p}`).join(' · ') : a.iapRange || '',
      ads: a.ads == null ? '' : a.ads ? 'yes' : 'no', age_rating: a.ageRating || '', size_mb: a.sizeMb ?? '', langs: a.langs ?? '',
      game_center: a.gameCenter == null ? '' : a.gameCenter ? 'yes' : 'no', video: a.video == null ? '' : a.video ? 'yes' : 'no',
      one_star_pct: a.oneStarPct ?? '', ratings_now: a.ratingsNow ?? '', multiplayer: a.mp == null ? '' : a.mp ? 'yes' : 'no',
      vs_date: baseDate || '', blurb: (a.blurb || '').slice(0, 160), notes: (a.notes || '').slice(0, 120),
      url: a.url || (store === 'ios' ? `https://apps.apple.com/us/app/id${a.id}` : `https://play.google.com/store/apps/details?id=${a.id}`),
      _ranks: a.ranks, _was: was,
    };
  }).sort((x, y) => (x.top_grossing || 999) - (y.top_grossing || 999) || (x.top_free || 999) - (y.top_free || 999) || x.rank - y.rank);

  // one row per category: who is on its charts, how much room new games have, what moved
  const cats = [...new Set(games.flatMap((g) => Object.keys(g._ranks).map((k) => k.split(':')[1])))].filter((c) => c !== all);
  const brief = (g) => ({ name: g.name, url: g.url, rank: 0, released: g.released });
  const kinds = cats.map((c) => {
    const on = (ch) => games.filter((g) => g._ranks[`${ch}:${c}`]).sort((x, y) => x._ranks[`${ch}:${c}`] - y._ranks[`${ch}:${c}`]);
    const free = on('free'), gross = on('grossing'), paid = on('paid');
    const inCat = [...new Set([...free, ...gross, ...paid])];
    const fresh = inCat.filter((g) => g.is_new === 'yes');
    const moved = inCat.filter((g) => g._was).map((g) => Math.max(...['free', 'grossing'].map((ch) => (g._ranks[`${ch}:${c}`] && g._was[`${ch}:${c}`] ? g._was[`${ch}:${c}`] - g._ranks[`${ch}:${c}`] : -Infinity))));
    const entered = base ? inCat.filter((g) => ['free', 'grossing', 'paid'].some((ch) => g._ranks[`${ch}:${c}`] && covered.has(`${ch}:${c}`) && !g._was?.[`${ch}:${c}`])) : [];
    const metric = (g) => Number(store === 'ios' ? g.ratings : g.installs) || 0;
    const rated = inCat.filter((g) => g.rating !== '');
    const top = (rows, ch, n) => rows.slice(0, n).map((g) => ({ ...brief(g), rank: g._ranks[`${ch}:${c}`] }));
    return {
      category: catName(c, cur), group: group(catName(c, cur)), games: inCat.length, size: free.reduce((s, g) => s + metric(g), 0),
      new_games: fresh.length, new_in_free: free.filter((g) => g.is_new === 'yes').length, new_in_grossing: gross.filter((g) => g.is_new === 'yes').length,
      grossing_top10_age_yrs: (() => { const m = median(gross.slice(0, 10).map((g) => g.age_days || null)); return m == null ? '' : +(m / 365).toFixed(1); })(),
      multiplayer_pct: inCat.length ? Math.round(100 * inCat.filter((g) => g.multiplayer === 'yes').length / inCat.length) : '',
      avg_rating: rated.length ? +(rated.reduce((s, g) => s + Number(g.rating), 0) / rated.length).toFixed(2) : '',
      climbers: base ? moved.filter((m) => m >= 10).length : '', entered: base ? entered.length : '',
      top_free_json: JSON.stringify(top(free, 'free', 3)), top_grossing_json: JSON.stringify(top(gross, 'grossing', 3)),
      top_new_json: JSON.stringify(fresh.sort((x, y) => x.rank - y.rank).slice(0, 3).map((g) => ({ ...brief(g), rank: g.rank, chart: g.chart }))),
      vs_date: baseDate || '',
    };
  }).sort((a, b) => b.size - a.size).map((k, i) => ({ rank: i + 1, ...k }));

  const GCOLS = ['name', 'dev', 'category', 'group', 'chart', 'rank', 'move', 'new_on_charts', 'top_free', 'top_grossing', 'top_paid', 'charts', 'countries', 'countries_list',
    'rating', 'ratings', ...(store === 'ios' ? ['ratings_now'] : ['installs', 'installs_label', 'one_star_pct']), 'per_day', 'released', 'age_days', 'is_new', 'updated', 'days_since_update', 'first_seen',
    'price', 'iap', 'iap_detail', ...(store === 'ios' ? ['size_mb', 'langs', 'game_center'] : ['ads', 'video']), 'age_rating', 'multiplayer', 'vs_date', 'blurb', 'notes', 'url'];
  writeFileSync(`out/${out}_games.csv`, csv(games, GCOLS));
  writeFileSync(`out/${out}_kinds.csv`, csv(kinds, ['rank', 'category', 'group', 'games', 'size', 'new_games', 'new_in_free', 'new_in_grossing', 'grossing_top10_age_yrs',
    'multiplayer_pct', 'avg_rating', 'climbers', 'entered', 'top_free_json', 'top_grossing_json', 'top_new_json', 'vs_date']));
  console.log(`${store}: ${games.length} games, ${kinds.length} categories, moves vs ${baseDate || 'nothing yet'} (${countries.length} more countries)`);
}

build({ store: 'ios', file: 'apple', all: '6014', out: 'ios', catName: (c, cur) => APPLE_NAMES[c] || String(cur.catNames?.[c] || c).replace(/^Applications in /, '') });
build({ store: 'android', file: 'play', all: 'GAME', out: 'android', catName: (c) => playName(c) });
