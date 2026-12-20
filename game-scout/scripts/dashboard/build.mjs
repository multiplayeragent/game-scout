// Build the dashboard: one self-contained HTML file (data, charts and page code inline; works offline).
// Usage: node <skill>/scripts/dashboard/build.mjs [out=out/game-scout.html] [--history 8]  (run from the workspace folder)
// Also saves out/*.csv into this run's folder, history/<run id>/ (the newest one; run.mjs makes it), so every
// rebuild keeps the run's latest shortlist. The page embeds slim copies of the --history most recent earlier
// runs (default 8; about 0.7 MB each) so it can compare runs and show sub-report trends offline.
import { readFileSync, writeFileSync, readdirSync, existsSync, mkdirSync, copyFileSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const hi = argv.indexOf('--history');
const KEEP = hi >= 0 ? Math.max(0, Number(argv[hi + 1]) || 0) : 8;
const OUT = argv.find((a, i) => !a.startsWith('--') && i !== hi + 1) || 'out/game-scout.html';

function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; }
    else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift() || [];
  return rows.filter((r) => r.length > 1 || r[0] !== '').map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? ''])));
}

const data = {};
if (existsSync('out')) for (const f of readdirSync('out').filter((x) => x.endsWith('.csv'))) data[f.replace(/\.csv$/, '')] = parseCsv(readFileSync(join('out', f), 'utf8'));
if (!Object.keys(data).length) { console.error('No out/*.csv here. Run the collectors and cross/analyze.mjs first, from the workspace folder.'); process.exit(1); }

// ---- runs: save this one, read the earlier ones
const G = await import(new URL('../shared/groups.mjs', import.meta.url));
const readMeta = (id) => { try { return JSON.parse(readFileSync(join('history', id, 'meta.json'), 'utf8')); } catch { return { id }; } };
const runDirs = () => (existsSync('history') ? readdirSync('history').filter((d) => /^[\w-]+$/.test(d)) : [])
  .map((id) => ({ ...readMeta(id), id })).sort((a, b) => String(b.at || b.id).localeCompare(String(a.at || a.id)));
let current = runDirs()[0];
if (!current) {
  // a workspace from before run history: file what is in out/ under the last run's date
  let lastAt = new Date().toISOString();
  try { lastAt = JSON.parse(readFileSync('data/last-run.json', 'utf8')).at || lastAt; } catch {}
  current = { id: lastAt.slice(0, 10), at: lastAt };
  mkdirSync(join('history', current.id), { recursive: true });
  writeFileSync(join('history', current.id, 'meta.json'), JSON.stringify(current, null, 1) + '\n');
}
for (const f of readdirSync('out').filter((x) => x.endsWith('.csv'))) copyFileSync(join('out', f), join('history', current.id, f));
const SLIM = { hits: ['appid', 'name', 'tags', 'reviews', 'est_revenue', 'url'], roblox_games: ['name', 'style', 'players_now', 'url'],
  web: ['name', 'site', 'genre', 'group', 'plays', 'is_new', 'url'], ideas: ['id', 'idea', 'combo', 'group', 'pitch', 'total'], roblox_ideas: ['id', 'idea', 'combo', 'group', 'pitch', 'total'],
  roblox_styles: ['rank', 'style', 'group', 'games', 'players_now', 'share_pct', 'growth_30d_pct', 'new_share_pct'], mobile_ideas: ['id', 'idea', 'combo', 'group', 'pitch', 'total'],
  ads_games: ['name', 'dev', 'group', 'meta_ads', 'google_ads_max', 'tiktok_top_ads', 'url'], ads_tiktok: ['id', 'brand', 'game', 'group', 'likes', 'link'] };
const slim = (name, rows) => (SLIM[name] ? rows.map((r) => Object.fromEntries(SLIM[name].map((k) => [k, r[k] ?? '']))) : rows);
const runs = runDirs().map((m, i) => {
  const t = {};
  for (const n of G.SOURCES) { const f = join('history', m.id, n + '.csv'); if (existsSync(f)) t[n] = parseCsv(readFileSync(f, 'utf8')); }
  const isCur = m.id === current.id;
  return { id: m.id, at: m.at, mode: m.mode || '', current: isCur, has: Object.keys(t).length, totals: G.totals(t, null),
    tables: !isCur && i <= KEEP ? Object.fromEntries(Object.entries(t).map(([n, rows]) => [n, slim(n, rows)])) : null };
}).filter((r) => r.current || r.has);
// write-ups Claude saved for sub-reports (Workflow 4), linked from the page
const reports = existsSync('reports') ? readdirSync('reports').filter((f) => f.endsWith('.md')).map((f) => {
  const head = readFileSync(join('reports', f), 'utf8').slice(0, 600);
  return { file: f, title: (head.match(/^#\s+(.+)$/m) || [])[1] || f, focus: ((head.match(/^focus:\s*(.+)$/m) || [])[1] || '').trim() };
}) : [];
// prototypes the build sessions recorded (ideas/proto.mjs), shown beside each way to build an idea
// questions asked with ask.mjs ("Has this game been made?")
let asks = [];
try { asks = JSON.parse(readFileSync('data/asks.json', 'utf8')); } catch {}
// ad lookups saved by ads/lookup.mjs (data/ads-search/*.json), newest first; pictures are paths under out/
const adLookups = existsSync('data/ads-search') ? readdirSync('data/ads-search').filter((f) => f.endsWith('.json')).map((f) => {
  try { return { key: f.replace(/\.json$/, ''), ...JSON.parse(readFileSync(join('data/ads-search', f), 'utf8')) }; } catch { return null; }
}).filter(Boolean).sort((a, b) => String(b.at).localeCompare(String(a.at))) : [];
// every lookup ever made (lookup.mjs keeps each in data/ads-search/history/), newest 60, with the saved ones from before
const HD = 'data/ads-search/history';
const adHistory = (existsSync(HD) ? readdirSync(HD).filter((f) => f.endsWith('.json')).map((f) => { try { return JSON.parse(readFileSync(join(HD, f), 'utf8')); } catch { return null; } }).filter(Boolean) : []);
for (const r of adLookups) if (!adHistory.some((h) => h.q === r.q && h.at === r.at)) adHistory.push(r);
adHistory.sort((a, b) => String(b.at).localeCompare(String(a.at))).splice(60);
// the day's graphic (cross/daily.mjs): its facts; the picture and card are files next to each page (out/, history/<run>/)
let daily = null;
try { daily = JSON.parse(readFileSync('data/daily.json', 'utf8')); delete daily.prompt; } catch {}
if (daily?.run && daily.run !== current.id) daily = null;   // another run's
let protos = {};
try { protos = JSON.parse(readFileSync('data/prototypes.json', 'utf8')); } catch {}
// folders relative to the workspace (as proto.mjs records them), never a full path: the page may be shared
protos = Object.fromEntries(Object.entries(protos).map(([id, ways]) => [id, Object.fromEntries(Object.entries(ways || {}).map(([w, p]) => [w, { ...p, dir: /^([a-z]:|[\\/])/i.test(String(p?.dir || '')) ? basename(String(p.dir)) : String(p?.dir || '') }]))]));
// the shared rules, inlined as a plain script (window.GS_GROUPS)
const groupsSrc = readFileSync(join(here, '..', 'shared', 'groups.mjs'), 'utf8');
const groupsJs = 'window.GS_GROUPS=(function(){' + groupsSrc.replace(/^export /gm, '') + '\nreturn { RULES, GROUPS, group, steamGroup, FOCUS_KINDS, filterRows, parseFocus, focusKey, totals, SOURCES };})();';

const d3Path = join(here, '..', 'node_modules', 'd3', 'dist', 'd3.min.js');
if (!existsSync(d3Path)) { console.error(`Missing ${d3Path}: run npm install in ${join(here, '..')}`); process.exit(1); }
const d3 = readFileSync(d3Path, 'utf8');
const app = readFileSync(join(here, 'app.js'), 'utf8');
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
// only the folder's name, not its full path: the page may be shared
// the page is written twice: out/game-scout.html (the latest) and history/<run id>/game-scout.html (this run's own,
// so the day bar can step back to it). `pages` = runs that have their own page, for the bar's links.
const pages = runs.filter((r) => r.id === current.id || existsSync(join('history', r.id, 'game-scout.html'))).map((r) => r.id);
const page = (where) => { const meta = { built: new Date().toISOString(), dir: basename(resolve('.')), run: current.id, where, pages };
  return readFileSync(join(here, 'template.html'), 'utf8')
  .replace('__FAVICON__', () => png('favicon.png')).replace('__LOGO__', () => png('logo.png'))
  .replace('/*__D3__*/', () => safe(d3))
  .replace('/*__DATA__*/', () => safe(`window.GS_DATA=${JSON.stringify(data)};window.GS_META=${JSON.stringify(meta)};window.GS_RUNS=${JSON.stringify(runs)};window.GS_REPORTS=${JSON.stringify(reports)};window.GS_PROTOS=${JSON.stringify(protos)};window.GS_ASKS=${JSON.stringify(asks)};window.GS_ADS=${JSON.stringify(adLookups)};window.GS_ADS_HIST=${JSON.stringify(adHistory)};window.GS_DAILY=${JSON.stringify(daily)};${groupsJs}`))
  .replace('/*__APP__*/', () => safe(app))
  .replace('/*__HISTORY__*/', () => safe(readFileSync(join(here, 'history.js'), 'utf8'))); };
const png = (f) => (existsSync(join(here, f)) ? 'data:image/png;base64,' + readFileSync(join(here, f)).toString('base64') : '');
const html = page('out');
writeFileSync(OUT, html);
writeFileSync(join('history', current.id, 'game-scout.html'), page('history'));
console.log(`wrote ${resolve(OUT)} (${Math.round(html.length / 1024)} KB; run ${current.id}; ${runs.filter((r) => r.tables).length} of ${runs.length - 1} earlier runs embedded; datasets: ${Object.keys(data).join(', ')})`);
