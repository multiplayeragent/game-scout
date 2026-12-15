// Look at a slice of a CSV without printing the whole file (the CSVs have quoted commas, so don't split on ",").
// Usage (from the workspace):
//   node "$S/query.mjs" out/web.csv --where "site=CrazyGames" --where "plays>=1000000" --cols name,plays,genre --sort -plays --limit 20
//   node "$S/query.mjs" out/genres.csv --where "group~tycoon"      (~ = contains, case-insensitive)
//   node "$S/query.mjs" out/hits.csv --cols                         (just list the columns)
//   node "$S/query.mjs" out/rising.csv --focus "group:Tycoon & idle"  (a sub-report's slice, as the dashboard filters it;
//        group:<kind of game> | tag:<Steam tag> | word:<text>; works on any of the dashboard's files, history/<run>/ too)
// Filters: field=value, field~text, field>=n, field<=n, field!=value. Sort: field (ascending) or -field (descending).
import { readFileSync } from 'node:fs';
import { basename } from 'node:path';
import { filterRows, parseFocus, GROUPS } from './shared/groups.mjs';

const [file, ...rest] = process.argv.slice(2);
if (!file) { console.error('usage: node query.mjs <file.csv> [--where f=v]… [--cols a,b] [--sort -field] [--limit n]'); process.exit(1); }
function parseCsv(text) {
  const rows = []; let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) { if (ch === '"') { if (text[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += ch; }
    else if (ch === '"') q = true; else if (ch === ',') { row.push(cur); cur = ''; }
    else if (ch === '\n') { row.push(cur); rows.push(row); row = []; cur = ''; } else if (ch !== '\r') cur += ch;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const head = rows.shift() || [];
  return { head, rows: rows.filter((r) => r.length > 1 || r[0] !== '').map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] ?? '']))) };
}
const { head, rows } = parseCsv(readFileSync(file, 'utf8'));
const where = [], opt = { limit: 25 };
for (let i = 0; i < rest.length; i++) {
  const a = rest[i];
  if (a === '--where') where.push(rest[++i]);
  else if (a === '--cols') opt.cols = rest[i + 1] && !rest[i + 1].startsWith('--') ? rest[++i].split(',') : 'list';
  else if (a === '--sort') opt.sort = rest[++i];
  else if (a === '--limit') opt.limit = Number(rest[++i]);
  else if (a === '--focus') { opt.focus = parseFocus(rest[++i]); if (!opt.focus) { console.error('--focus takes group:<kind>, tag:<tag> or word:<text>. Kinds: ' + GROUPS.join(', ')); process.exit(1); } }
}
if (opt.cols === 'list') { console.log(head.join('\n')); process.exit(0); }
const num = (v) => (v === '' || v == null ? NaN : Number(v));
let out = (opt.focus ? filterRows(basename(file).replace(/\.csv$/, ''), rows, opt.focus) : rows).filter((r) => where.every((w) => {
  const m = w.match(/^([\w ]+?)(>=|<=|!=|=|~)(.*)$/);
  if (!m) { console.error('bad filter', w); process.exit(1); }
  const [, f, op, v] = m, x = r[f.trim()];
  if (x === undefined) { console.error(`no column "${f}" in ${file}; columns: ${head.join(', ')}`); process.exit(1); }
  return op === '=' ? x === v : op === '!=' ? x !== v : op === '~' ? String(x).toLowerCase().includes(v.toLowerCase()) : op === '>=' ? num(x) >= Number(v) : num(x) <= Number(v);
}));
if (opt.sort) {
  const desc = opt.sort.startsWith('-'), f = opt.sort.replace(/^-/, '');
  out.sort((a, b) => { const x = num(a[f]), y = num(b[f]); const c = Number.isFinite(x) && Number.isFinite(y) ? x - y : String(a[f]).localeCompare(String(b[f])); return desc ? -c : c; });
}
const cols = opt.cols || head.filter((h) => !/_json$/.test(h));
console.log(`${out.length} of ${rows.length} rows${out.length > opt.limit ? `, first ${opt.limit}` : ''}`);
console.log(cols.join('\t'));
for (const r of out.slice(0, opt.limit)) console.log(cols.map((c) => String(r[c] ?? '').slice(0, 80)).join('\t'));
