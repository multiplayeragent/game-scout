// Run the collectors, then the analysis and the dashboard, from the workspace folder.
// Usage: node <skill>/scripts/run.mjs [quick|full] [--only steam,roblox,mobile,web] [--skip …]
//   quick (default, ~40 min first time): Steam's last 90 days (details for the 300 most-reviewed), 150 Roblox
//         histories, top 50 per Google Play chart, about half the Y8 and PlayDrop pages.
//   full  (~3 h first time): Steam's last 365 days, 400 Roblox histories, top 100 per Play chart, every list page.
//   Reruns within 6 days reuse cached details and are much faster.
// A source that fails is reported and skipped; the rest still run. Rerunning resumes from caches.
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const mode = args.find((a) => a === 'quick' || a === 'full') || 'quick';
const list = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1].split(',').map((s) => s.trim()) : null; };
const only = list('--only'), skip = list('--skip') || [];
const Q = mode === 'quick';

const STEPS = [
  ['steam', 'steam/collect.mjs', [Q ? '90' : '365']],
  ['steam', 'steam/enrich.mjs', Q ? ['200', '300'] : ['500']],
  ['steam', 'steam/analyze.mjs', [Q ? '200' : '500']],
  ['roblox', 'roblox/collect.mjs', []],
  ['roblox', 'roblox/history.mjs', [Q ? '150' : '400']],
  ['mobile', 'mobile/apple.mjs', []],
  ['mobile', 'mobile/play.mjs', [Q ? '50' : '100']],
  ['web', 'portals/collect.mjs', []],
  ['web', 'portals/y8.mjs', Q ? ['quick'] : []],
  ['web', 'portals/playgama.mjs', []],
  ['web', 'portals/playdrop.mjs', Q ? ['quick'] : []],
];
if (!existsSync(join(here, 'node_modules', 'd3'))) {
  console.log('installing script dependencies…');
  const r = spawnSync('npm', ['install', '--silent'], { cwd: here, stdio: 'inherit', shell: process.platform === 'win32' });
  if (r.status !== 0) { console.error('npm install failed in', here); process.exit(1); }
}
mkdirSync('data', { recursive: true }); mkdirSync('out', { recursive: true });
const report = [];
const failed = new Set();
for (const [group, file, a] of STEPS) {
  if ((only && !only.includes(group)) || skip.includes(group) || failed.has(group)) continue;
  const t = Date.now();
  console.log(`\n▶ ${file} ${a.join(' ')}`);
  const r = spawnSync(process.execPath, [join(here, file), ...a], { stdio: 'inherit' });
  const ok = r.status === 0;
  if (!ok) failed.add(group);
  report.push({ step: file, ok, minutes: +((Date.now() - t) / 60000).toFixed(1) });
}
for (const f of ['cross/analyze.mjs', 'dashboard/build.mjs']) {
  console.log(`\n▶ ${f}`);
  const r = spawnSync(process.execPath, [join(here, f)], { stdio: 'inherit' });
  report.push({ step: f, ok: r.status === 0 });
}
writeFileSync('data/last-run.json', JSON.stringify({ at: new Date().toISOString(), mode, report }, null, 1));
console.log('\n' + report.map((s) => `${s.ok ? 'ok  ' : 'FAIL'} ${s.step}${s.minutes != null ? ` (${s.minutes} min)` : ''}`).join('\n'));
