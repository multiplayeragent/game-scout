// The day's graphic at the top of the dashboard: the breakout game on each platform, painted as one picture, with the
// numbers on top. Run from the workspace after cross/top10.mjs (run.mjs does):  node "$S/cross/daily.mjs"
//   reads out/*.csv → data/daily.json (the facts), out/daily-art.png (the picture: 4 panels, no text) and out/daily.png
//   (the card, for sharing), each also copied into this run's history/<run id>/ folder.
//   The picture needs the Codex CLI (optional: the user's own ChatGPT sign-in, no API key; see shared/codex-image.mjs);
//   the card needs Playwright (optional). Without them the page still shows the numbers.
//   DAILY_NO_ART=1  no picture    DAILY_FORCE=1  paint again even if this run already has one
// The picture never shows real game art: each panel is an original scene in the spirit of that kind of game.
import { writeFileSync, existsSync, readFileSync, readdirSync, copyFileSync, mkdirSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { readCsv } from '../shared/mentions.mjs';
import { codexImage } from '../shared/codex-image.mjs';
import { chromium } from '../shared/browser.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const rd = (n) => readCsv(join('out', `${n}.csv`));
const num = (v) => Number(v) || 0;
const k = (n) => { n = num(n); return n >= 1e9 ? (n / 1e9).toFixed(1).replace(/\.0$/, '') + 'B' : n >= 1e6 ? (n / 1e6).toFixed(1).replace(/\.0$/, '') + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(Math.round(n)); };
const firstTag = (g) => String(g || '').split(' · ')[0];
// this run: the newest history/<id>/ (run.mjs makes it), like dashboard/build.mjs
const meta = (id) => { try { return JSON.parse(readFileSync(join('history', id, 'meta.json'), 'utf8')); } catch { return { id }; } };
const run = (existsSync('history') ? readdirSync('history').filter((d) => /^[\w-]+$/.test(d)) : []).map((id) => ({ ...meta(id), id })).sort((a, b) => String(b.at || b.id).localeCompare(String(a.at || a.id)))[0];
const hist = run ? join('history', run.id) : null;

const rising = rd('rising'), sum = rd('summary')[0] || {};
const top = (platform) => rising.filter((r) => r.platform === platform).sort((a, b) => num(b.per_day) - num(a.per_day))[0];
const panels = [];
const s = top('Steam');
if (s) panels.push({ platform: 'Steam', name: s.name, url: s.url, kind: firstTag(s.genre), group: s.group, big: `${k(s.per_day)} reviews a day`, line: `${k(s.metric)} reviews in ${s.age_days} days` });
const r = top('Roblox');
if (r) panels.push({ platform: 'Roblox', name: r.name, url: r.url, kind: r.genre, group: r.group, big: `${k(r.metric)} playing now`, line: r.age_days ? `made ${r.age_days} days ago` : '' });
const a = top('App Store'), g = top('Google Play');
const m = a || g;
if (m) panels.push({ platform: m.platform, name: m.name, url: m.url, kind: firstTag(m.genre), group: m.group, big: `${k(m.per_day)} ${m.metric_label} a day`, line: `${k(m.metric)} ${m.metric_label} in ${m.age_days} days` });
const w = rd('web').filter((x) => x.is_new === 'yes' && num(x.plays) > 0).sort((x, y) => num(y.plays) - num(x.plays))[0];
if (w) panels.push({ platform: w.site, name: w.name, url: w.url, kind: w.genre, group: w.group, big: `${k(w.plays)} plays`, line: `new on ${w.site}${w.multiplayer === 'yes' ? ' · multiplayer' : ''}` });

// the row of headline numbers under the picture
const stats = [];
if (sum.releases) stats.push({ label: `Steam games that passed ${sum.min_reviews || 'the line of'} reviews`, value: `${num(sum.hits).toLocaleString('en-US')} of ${num(sum.releases).toLocaleString('en-US')}`,
  note: `${sum.hit_rate_pct}% of ${sum.window_days}-day releases`, anchor: 'steam' });
const styles = rd('roblox_styles').filter((x) => num(x.share_pct) >= 3 && x.growth_30d_pct !== '').sort((x, y) => num(y.growth_30d_pct) - num(x.growth_30d_pct));
if (styles[0]) stats.push({ label: 'Fastest-growing kind on Roblox', value: styles[0].style, note: `${num(styles[0].growth_30d_pct) > 0 ? '+' : ''}${styles[0].growth_30d_pct}% players vs 30 days earlier · ${styles[0].share_pct}% share`, anchor: 'roblox' });
if (a && g && m === a) stats.push({ label: 'Fastest new game on Google Play', value: g.name, url: g.url, note: `${k(g.per_day)} ${g.metric_label} a day, ${g.age_days} days old` });
const idea = rd('ideas').sort((x, y) => num(x.rank) - num(y.rank))[0];
if (idea) stats.push({ label: 'Top idea to build', value: idea.idea, note: `scores ${idea.total}/25${idea.confidence ? ` · ${idea.confidence}% confidence` : ''}`, anchor: 'shortlist' });

const day = (run?.at || new Date().toISOString()).slice(0, 10);
const date = new Date(Date.parse(day + 'T12:00:00Z')).toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const daily = { run: run?.id || null, date, panels, stats, art: null, card: null, at: new Date().toISOString() };

// one picture, a panel per platform left to right, no text; the page lays the numbers over the lower part of each
const prompt = `A wide 1536x1024 illustration split into ${panels.length} equal vertical panels side by side, left to right, with thin dark gutters between them. `
  + 'Each panel is a vivid, original scene from a different video game, like game key art, all panels in ONE shared style: '
  + 'bold painterly digital illustration, rich color, dramatic light, a clear hero subject in the upper middle of each panel. '
  + panels.map((p, i) => `Panel ${i + 1}: a ${p.kind || p.group} game (${p.group}) whose theme matches the title "${p.name}"; invent your own characters and world.`).join(' ')
  + ' Keep the lower third of every panel simpler and darker (a ground, floor or shadow) because captions will be placed over it. '
  + 'No text, letters, numbers, logos or UI anywhere in the image.';
daily.prompt = prompt;
const art = 'out/daily-art.png', histArt = hist && join(hist, 'daily-art.png');
if (histArt && existsSync(histArt) && !process.env.DAILY_FORCE) copyFileSync(histArt, art);   // this run was painted already
else if (!process.env.DAILY_NO_ART && panels.length) {
  console.log('painting the daily picture with Codex…');
  const ok = await codexImage(prompt, resolve(art), { log: console.log });
  console.log(ok ? `art: ${art}` : 'art: none this run (the page shows the numbers without a picture)');
  if (ok && histArt) copyFileSync(art, histArt);
}
// out/daily-art.png from an earlier run is not this run's picture
if (existsSync(art) && (!histArt || existsSync(histArt))) daily.art = 'daily-art.png';

// the shareable card: the same layout as the page header, rendered to a PNG (needs Playwright)
const c = await chromium();
if (c) try {
  const esc = (t) => String(t ?? '').replace(/[&<>"]/g, (x) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[x]);
  const uri = (f) => 'data:image/png;base64,' + readFileSync(f).toString('base64');
  const logo = join(here, '..', 'dashboard', 'logo.png');
  const html = `<!doctype html><meta charset="utf-8"><style>
    body{margin:0;background:#11151f;font-family:Segoe UI,system-ui,sans-serif;color:#fff}
    .c{width:1200px;height:800px;position:relative;overflow:hidden;background:#11151f}
    .art{position:absolute;inset:0 0 150px 0;background:#1f2a44 ${daily.art ? `url('${uri(art)}')` : ''} center/cover}
    .top{position:absolute;left:0;right:0;top:0;padding:22px 28px;display:flex;align-items:center;gap:14px;background:linear-gradient(#000c,#0000);text-shadow:0 1px 3px #000}
    .top img{width:52px;height:52px}.top b{font-size:30px;font-family:Georgia,serif;font-weight:400}.top span{margin-left:auto;font-size:18px;opacity:.85}
    .ps{position:absolute;left:0;right:0;bottom:150px;display:grid;grid-template-columns:repeat(${Math.max(1, panels.length)},1fr)}
    .p{padding:60px 16px 16px;background:linear-gradient(#0000,#000d 45%)}
    .pl{font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:#f2b84b;font-weight:700}
    .n{font-size:21px;font-weight:700;margin:4px 0 2px;line-height:1.15}.bg{font-size:26px;font-weight:800;color:#5ccf8a}.ln{font-size:14px;opacity:.85}
    .st{position:absolute;left:0;right:0;bottom:0;height:150px;display:grid;grid-template-columns:repeat(${Math.max(1, stats.length)},1fr);gap:1px;background:#2a3350}
    .s{background:#161c2b;padding:16px 18px}.sl{font-size:13px;opacity:.7}.sv{font-size:20px;font-weight:700;margin:4px 0;line-height:1.2}.sn{font-size:13px;opacity:.75}
  </style><div class="c"><div class="art"></div>
  <div class="top">${existsSync(logo) ? `<img src="${uri(logo)}">` : ''}<b>Game Scout</b><span>What's breaking out · ${esc(date)}</span></div>
  <div class="ps">${panels.map((p) => `<div class="p"><div class="pl">${esc(p.platform)}</div><div class="n">${esc(p.name)}</div><div class="bg">${esc(p.big)}</div><div class="ln">${esc(p.line)}</div></div>`).join('')}</div>
  <div class="st">${stats.map((x) => `<div class="s"><div class="sl">${esc(x.label)}</div><div class="sv">${esc(x.value)}</div><div class="sn">${esc(x.note)}</div></div>`).join('')}</div></div>`;
  const b = await c.launch();
  try {
    const pg = await b.newPage({ viewport: { width: 1200, height: 800 } });
    await pg.setContent(html, { waitUntil: 'load' });
    await pg.locator('.c').screenshot({ path: 'out/daily.png' });
  } finally { await b.close(); }
  daily.card = 'daily.png';
  if (hist) copyFileSync('out/daily.png', join(hist, 'daily.png'));
  console.log('card: out/daily.png');
} catch (e) { console.log('card: skipped (' + e.message.split('\n')[0] + ')'); }
else console.log('card: skipped (no Playwright)');

mkdirSync('data', { recursive: true });
writeFileSync('data/daily.json', JSON.stringify(daily, null, 1) + '\n');
if (hist) writeFileSync(join(hist, 'daily.json'), JSON.stringify(daily, null, 1) + '\n');
console.log(JSON.stringify({ panels: panels.map((p) => `${p.platform}: ${p.name} (${p.big})`), stats: stats.map((x) => `${x.label}: ${x.value}`), art: !!daily.art, card: !!daily.card }, null, 1));
