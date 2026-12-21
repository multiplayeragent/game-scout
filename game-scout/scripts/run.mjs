// Run the collectors, then the analysis and the dashboard, from the workspace folder.
// Usage: node <skill>/scripts/run.mjs [quick|full] [--only steam,roblox,mobile,ads,web] [--skip …]
//   quick (default, ~40 min first time): Steam's last 90 days (details for the 300 most-reviewed), 150 Roblox
//         histories, top 50 per Google Play chart, about half the Y8 and PlayDrop pages, ads for 20 top mobile
//         games and TikTok's top game ads in 6 countries.
//   full  (~3 h first time): Steam's last 365 days, 400 Roblox histories, top 100 per Play chart, every list page,
//         ads for 30 games and TikTok in 11 countries.
//   ads run after the mobile steps; TikTok and Meta need Playwright (optional, see ads/lib.mjs).
//   Reruns within 6 days reuse cached details and are much faster.
// The four platforms run side by side (each is a different site, read one request at a time); the steps
// inside a platform run in order. Each step logs to logs/<step>.log. A platform whose step fails is
// reported and skipped; the rest still run. Rerunning resumes from caches.
// Each run gets an id (its date) and a folder history/<id>/; dashboard/build.mjs saves the run's CSVs
// there, so later dashboards can compare runs.
import { spawn, spawnSync } from 'node:child_process';
import { dirname, join, basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, writeFileSync, readFileSync, rmSync, openSync, closeSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const mode = args.find((a) => a === 'quick' || a === 'full') || 'quick';
const list = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1].split(',').map((s) => s.trim()) : null; };
const only = list('--only'), skip = list('--skip') || [];
const Q = mode === 'quick';

const CHAINS = {
  steam: [['steam/collect.mjs', [Q ? '90' : '365']], ['steam/enrich.mjs', Q ? ['200', '300'] : ['500']], ['steam/analyze.mjs', [Q ? '200' : '500']]],
  roblox: [['roblox/collect.mjs', []], ['roblox/history.mjs', [Q ? '150' : '400']]],
  mobile: [['mobile/apple.mjs', []], ['mobile/play.mjs', [Q ? '50' : '100']], ['mobile/build.mjs', []]],
  web: [['portals/collect.mjs', []], ['portals/y8.mjs', Q ? ['quick'] : []], ['portals/playgama.mjs', []], ['portals/playdrop.mjs', Q ? ['quick'] : []], ['portals/ytplayables.mjs', []]],
};
// ads read the mobile charts, so they run after the mobile steps (alone with --only ads, on the last mobile data)
const want = (g) => (!only || only.includes(g)) && !skip.includes(g);
const ADS = [['ads/collect.mjs', Q ? ['20', '6'] : ['30', '11']]];
if (want('ads')) { if (want('mobile')) CHAINS.mobile.push(...ADS); else CHAINS.ads = ADS; }
if (!existsSync(join(here, 'node_modules', 'd3'))) {
  console.log('installing script dependencies…');
  const r = spawnSync('npm', ['install', '--silent'], { cwd: here, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('npm install failed in', here); process.exit(1); }
}
mkdirSync('data', { recursive: true }); mkdirSync('out', { recursive: true }); mkdirSync('logs', { recursive: true });

// one run at a time in a workspace
const LOCK = 'data/run.lock';
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const held = existsSync(LOCK) ? JSON.parse(readFileSync(LOCK, 'utf8')) : null;
if (held && alive(held.pid)) { console.error(`A run is already going in this workspace (pid ${held.pid}, started ${held.at}).`); process.exit(1); }
writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
process.on('exit', () => { try { if (JSON.parse(readFileSync(LOCK, 'utf8')).pid === process.pid) rmSync(LOCK); } catch {} });

// this run's id: its local date, with -2, -3… for a second run that day
const at = new Date();
const day = `${at.getFullYear()}-${String(at.getMonth() + 1).padStart(2, '0')}-${String(at.getDate()).padStart(2, '0')}`;
let runId = day;
for (let i = 2; existsSync(join('history', runId)); i++) runId = `${day}-${i}`;
mkdirSync(join('history', runId), { recursive: true });
writeFileSync(join('history', runId, 'meta.json'), JSON.stringify({ id: runId, at: at.toISOString(), mode, only: only || 'all' }, null, 1) + '\n');

const t00 = Date.now();
const mins = (t) => ((Date.now() - t) / 60000).toFixed(1);
const report = [];
function step(file, a) {
  return new Promise((resolve) => {
    const t = Date.now(), name = file.replace(/\.mjs$/, '').replace('/', '-');
    const fd = openSync(join('logs', `${name}.log`), 'w');
    console.log(`[+${mins(t00)}m] ▶ ${file} ${a.join(' ')}`);
    const p = spawn(process.execPath, [join(here, file), ...a], { stdio: ['ignore', fd, fd] });
    const end = (ok) => {
      closeSync(fd);
      console.log(`[+${mins(t00)}m] ${ok ? 'ok  ' : 'FAIL'} ${file} (${mins(t)} min)${ok ? '' : ` — see logs/${name}.log`}`);
      report.push({ step: file, ok, minutes: +mins(t) });
      resolve(ok);
    };
    p.on('error', () => end(false));
    p.on('close', (code) => end(code === 0));
  });
}
await Promise.all(Object.entries(CHAINS)
  .filter(([g]) => want(g))
  .map(async ([, steps]) => { for (const [f, a] of steps) if (!(await step(f, a))) return; }));
for (const f of ['cross/analyze.mjs', 'cross/top10.mjs', 'cross/daily.mjs', 'dashboard/build.mjs']) await step(f, []);

writeFileSync('data/last-run.json', JSON.stringify({ at: at.toISOString(), runId, mode, report }, null, 1));
console.log(`\nRun ${runId} (${mode}) in ${mins(t00)} min:\n` + report.map((s) => `${s.ok ? 'ok  ' : 'FAIL'} ${s.step} (${s.minutes} min)`).join('\n'));
console.log(`Workspace: ${basename(process.cwd())}. Dashboard: out/game-scout.html`);
