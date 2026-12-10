// Build the dashboard: one self-contained HTML file (data, charts and page code inline; works offline).
// Usage: node <skill>/scripts/dashboard/build.mjs [out=out/game-scout.html]  (run from the workspace folder)
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const OUT = process.argv[2] || 'out/game-scout.html';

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

const d3Path = join(here, '..', 'node_modules', 'd3', 'dist', 'd3.min.js');
if (!existsSync(d3Path)) { console.error(`Missing ${d3Path}: run npm install in ${join(here, '..')}`); process.exit(1); }
const d3 = readFileSync(d3Path, 'utf8');
const app = readFileSync(join(here, 'app.js'), 'utf8');
const safe = (s) => s.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
// only the folder's name, not its full path: the page may be shared
const meta = { built: new Date().toISOString(), dir: basename(resolve('.')) };
const html = readFileSync(join(here, 'template.html'), 'utf8')
  .replace('/*__D3__*/', () => safe(d3))
  .replace('/*__DATA__*/', () => safe(`window.GS_DATA=${JSON.stringify(data)};window.GS_META=${JSON.stringify(meta)};`))
  .replace('/*__APP__*/', () => safe(app));
writeFileSync(OUT, html);
console.log(`wrote ${resolve(OUT)} (${Math.round(html.length / 1024)} KB; datasets: ${Object.keys(data).join(', ')})`);
