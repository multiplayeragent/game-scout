// Public ad data for games, read the way a visitor's browser reads it. No logins, no paid APIs.
//   TikTok Creative Center "Top Ads": TikTok's own list of high-performing ads (likes, CTR band, budget band),
//     page 1 of each list only (more needs a login), last 180 days. Read through a headless browser page,
//     because its API wants headers the page signs.
//   Meta Ad Library: every ad running now that matches a phrase, with its start date, advertiser and media.
//   Google Ads Transparency Center: an advertiser's ad count and each ad's first and last shown dates (plain HTTP).
// TikTok and Meta need a headless browser (Playwright, optional: it is a big download). Without it only Google runs;
// hasBrowser() says which. Video and picture links from TikTok and Meta expire within hours to days: the collectors
// save the pictures they show and keep the ids and page links, never the video links.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { chromium, BROWSER_HINT as HINT } from '../shared/browser.mjs';

const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 864e5;
export const BROWSER_HINT = 'TikTok and Meta need a headless browser: ' + HINT;

export async function hasBrowser() {
  const c = await chromium();
  if (!c) return false;
  try { const b = await c.launch(); await b.close(); return true; } catch { return false; }
}

// one browser, opened when first needed and closed after 5 idle minutes
let browser = null, ctx = null, idle = null;
const touch = () => { clearTimeout(idle); idle = setTimeout(() => closeBrowser(), 5 * 60e3); idle.unref?.(); };
async function context() {
  touch();
  if (!browser) {
    const c = await chromium();
    if (!c) throw new Error('no headless browser (Playwright is not installed)');
    browser = await c.launch(); ctx = await browser.newContext({ locale: 'en-US', userAgent: UA, viewport: { width: 1400, height: 1000 } });
  }
  return ctx;
}
export async function closeBrowser() { clearTimeout(idle); const b = browser; browser = ctx = null; tt = null; if (b) await b.close().catch(() => {}); }

// ---- TikTok Creative Center
let tt = null; // { page, headers, at }
async function tiktok() {
  touch();
  if (tt && Date.now() - tt.at < 15 * 60e3 && !tt.page.isClosed()) return tt;
  if (tt) await tt.page.close().catch(() => {});
  const page = await (await context()).newPage();
  let headers = null;
  page.on('request', (r) => { if (!headers && r.url().includes('/top_ads/v2/list')) headers = r.headers(); });
  await page.goto('https://ads.tiktok.com/business/creativecenter/inspiration/topads/pc/en?period=180&region=US', { waitUntil: 'domcontentloaded', timeout: 60000 });
  for (let i = 0; i < 40 && !headers; i++) await sleep(500);
  if (!headers) throw new Error('TikTok Creative Center did not load its ad list');
  headers = Object.fromEntries(Object.entries(headers).filter(([k]) => /^(timestamp|lang|user-sign|anonymous-user-id|accept)$/.test(k)));
  tt = { page, headers, at: Date.now() };
  return tt;
}
// TikTok answers "too many requests" after about 30 quick calls: wait and try again (15 s, 30 s, 60 s)
async function ttGet(path) {
  for (let i = 0; ; i++) {
    const t = await tiktok();
    const j = await t.page.evaluate(([p, h]) => fetch(p, { headers: h }).then((r) => r.json()), [path, t.headers]);
    if (j.code === 0) return j.data;
    if (/too many/i.test(j.msg || '') && i < 3) { await sleep(15000 * 2 ** i); continue; }
    throw new Error(`TikTok ${path.split('?')[0]}: ${j.msg}`);
  }
}
const BUDGET = { 1: 'Low', 2: 'Medium', 3: 'High' };
const nice = (k) => String(k || '').replace(/^campaign_objective_/, '').replace(/_/g, ' ');
export const ttLink = (id) => `https://ads.tiktok.com/business/creativecenter/topads/${id}/pc/en`;
const ttAd = (m) => ({
  id: m.id, brand: m.brand_name || '', title: m.ad_title || '', likes: m.like ?? null, ctr: m.ctr ?? null, budget: BUDGET[m.cost] || '',
  objective: nice(m.objective_key), industry: m.industry_key || '', seconds: m.video_info?.duration ? Math.round(m.video_info.duration) : null,
  cover: m.video_info?.cover || '', comments: m.comment ?? null, countries: m.country_code || null, landing: m.landing_page || '', link: ttLink(m.id),
});
// TikTok's game industry and the objectives worth separating
export const TT_GAMES = 25000000000;
export const TT_OBJECTIVES = { '': 'any', 2: 'app installs', 3: 'conversions' };
export async function tiktokTop({ countries = ['US'], orders = ['for_you', 'like', 'ctr', 'impression'], objectives = ['', 2, 3], log = () => {} } = {}) {
  const ads = new Map();
  for (const c of countries) for (const o of orders) for (const obj of objectives) {
    let list = [];
    try { list = (await ttGet(`/creative_radar_api/v1/top_ads/v2/list?period=180&industry=${TT_GAMES}&page=1&limit=20&order_by=${o}&country_code=${c}${obj ? `&objective=${obj}` : ''}`))?.materials || []; }
    catch (e) { log(`tiktok ${c} ${o} ${obj}: ${e.message}`); }
    list.forEach((m, i) => {
      const a = ads.get(m.id) || { ...ttAd(m), seen_in: new Set(), lists: new Set(), best_pos: 99 };
      a.seen_in.add(c); a.lists.add(o); a.best_pos = Math.min(a.best_pos, i + 1);
      ads.set(m.id, a);
    });
    log(`tiktok ${c} ${o} ${obj || 'any'}: ${list.length}`);
    await sleep(1500);
  }
  return [...ads.values()].map((a) => ({ ...a, seen_in: [...a.seen_in], lists: [...a.lists] }));
}
export async function tiktokDetail(id) { return ttAd(await ttGet(`/creative_radar_api/v1/top_ads/v2/detail?material_id=${encodeURIComponent(id)}`)); }

// ---- Meta Ad Library
export const metaLink = (q, country = 'US') => `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=${country}&media_type=all&search_type=keyword_exact_phrase&q=${encodeURIComponent(`"${q}"`)}`;
export async function metaSearch(q, { country = 'US', scrolls = 3 } = {}) {
  const page = await (await context()).newPage();
  try {
    await page.goto(metaLink(q, country), { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForFunction(() => /results?\b|No ads match/.test(document.body.innerText), null, { timeout: 25000 }).catch(() => {});
    await sleep(2500);
    for (let i = 0; i < scrolls; i++) { await page.mouse.wheel(0, 6000); await sleep(1500); }
    const r = await page.evaluate(() => {
      const total = (document.body.innerText.match(/~?([\d,]+) results?/) || [])[1];
      const ids = [...document.querySelectorAll('span, div')].filter((e) => e.childElementCount === 0 && /^Library ID: \d+$/.test(e.textContent.trim()));
      const seen = new Set();
      const ads = ids.map((e) => {
        let c = e; while (c && !(c.innerText || '').includes('Sponsored')) c = c.parentElement;
        if (!c) return null;
        const id = e.textContent.replace(/\D/g, '');
        if (seen.has(id)) return null; seen.add(id);
        const lines = c.innerText.split('\n').map((s) => s.trim()).filter(Boolean), si = lines.indexOf('Sponsored');
        const v = c.querySelector('video');
        const imgs = [...c.querySelectorAll('img')].map((i) => i.src).filter((s) => /scontent|fbcdn/.test(s) && !/\/p\d+x\d+\/|s60x60|_s\./.test(s));
        return { id, started: (c.innerText.match(/Started running on ([A-Z][a-z]{2} \d+, \d{4})/) || [])[1] || '', versions: /multiple versions/.test(c.innerText),
          adv: lines[si - 1] || '', page: [...c.querySelectorAll('a[href*="facebook.com/"]')].map((a) => a.href).find((h) => !/ads\/library|l\.php/.test(h)) || '',
          text: lines.slice(si + 1).filter((s) => !/^\d+:\d+ \/ \d+:\d+$/.test(s) && !/^(https?:\/\/\S+|[\w.-]+\.(com|net|io|app|gg|games?)(\/\S*)?)$/i.test(s)).slice(0, 3).join(' ').slice(0, 240),
          video: !!v, poster: v?.poster || imgs[imgs.length - 1] || '' };
      }).filter(Boolean);
      return { total: total ? Number(total.replace(/,/g, '')) : ads.length ? ads.length : 0, ads };
    });
    const now = Date.now();
    for (const a of r.ads) { const t = Date.parse(a.started); a.days = Number.isFinite(t) ? Math.max(0, Math.round((now - t) / DAY)) : null; a.link = `https://www.facebook.com/ads/library/?id=${a.id}`; }
    return { q, link: metaLink(q, country), ...r };
  } finally { await page.close().catch(() => {}); }
}

// ---- Google Ads Transparency Center (plain requests)
// One request at a time, 2.5 s apart. Google sometimes answers Node's own HTTP client with 429 (its "unusual
// traffic" page) while curl gets through, so a refused call is tried with curl (part of Windows 10+, macOS and most
// Linux) when it is installed. If that fails too: the collector (googlePatient(true)) waits 30 s, 60 s, 120 s and
// tries again; a lookup from the page gives up at once and skips Google for 15 minutes, so it still answers in seconds.
const run = promisify(execFile);
let gNext = 0, gChain = Promise.resolve(), gPatient = false, gBlockedUntil = 0;
export const googlePatient = (on) => { gPatient = !!on; };
const BLOCKED = 'Google is limiting requests from this computer right now; try Look again in 15 minutes';
function gPost(svc, req) { const p = gChain.then(() => gSend(svc, req)); gChain = p.catch(() => {}); return p; }
async function gSend(svc, req) {
  const url = `https://adstransparency.google.com/anji/_/rpc/${svc}?authuser=`, body = 'f.req=' + encodeURIComponent(JSON.stringify(req));
  if (!gPatient && Date.now() < gBlockedUntil) throw new Error(BLOCKED);
  for (let i = 0; ; i++) {
    await sleep(Math.max(0, gNext - Date.now())); gNext = Date.now() + (gPatient ? 2500 : 600);
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', 'user-agent': UA }, body });
    if (r.ok) return r.json();
    try {
      const { stdout } = await run('curl', ['-s', '-f', '-X', 'POST', url, '-H', 'content-type: application/x-www-form-urlencoded', '-A', UA, '--data-binary', body], { timeout: 30000, maxBuffer: 20e6, windowsHide: true });
      return JSON.parse(stdout);
    } catch {}
    if (r.status === 429 && gPatient && i < 3) { await sleep(30000 * 2 ** i); continue; }
    if (r.status === 429) { gBlockedUntil = Date.now() + 15 * 60e3; throw new Error(BLOCKED); }
    throw new Error(`Google ${svc}: ${r.status}`);
  }
}
const FORMAT = { 1: 'text', 2: 'image', 3: 'video' };
export async function googleAdvertisers(q) {
  const j = await gPost('SearchService/SearchSuggestions', { 1: q, 2: 10, 3: 10 });
  return (j['1'] || []).filter((x) => x['1']).map((x) => ({ name: x['1']['1'], id: x['1']['2'], country: x['1']['3'] || '',
    ads_min: Number(x['1']['4']?.['2']?.['1']) || 0, ads_max: Number(x['1']['4']?.['2']?.['2']) || 0 }));
}
export async function googleCreatives(advId, n = 40) {
  const j = await gPost('SearchService/SearchCreatives', { 2: n, 3: { 12: { 1: '', 2: true }, 13: { 1: [advId] } }, 7: { 1: 1, 2: 0, 3: 2840 } });
  const ts = (x) => (x?.['1'] ? new Date(Number(x['1']) * 1000).toISOString().slice(0, 10) : '');
  return (j['1'] || []).map((c) => ({ id: c['2'], adv: c['12'] || '', format: FORMAT[c['4']] || '', first: ts(c['6']), last: ts(c['7']),
    preview: c['3']?.['1']?.['4'] || '', img: (String(c['3']?.['3']?.['2'] || '').match(/src="([^"]+)"/) || [])[1] || '',
    link: `https://adstransparency.google.com/advertiser/${c['1']}/creative/${c['2']}?region=US` }));
}
// what a Google ad shows: its preview script carries the ad's text, app and pictures
export async function googleDetails(ad) {
  if (!/^https:\/\/displayads-formats\.googleusercontent\.com\//.test(ad.preview || '')) return ad;
  try {
    const t = (await (await fetch(ad.preview, { headers: { 'user-agent': UA } })).text()).replace(/\\x27/g, "'").replace(/\\x26/g, '&');
    const kv = {}; for (const m of t.matchAll(/'(\w+)': '([^']{1,300})'/g)) kv[m[1]] ??= m[2];
    const img = (u) => (u && u.startsWith('//') ? 'https:' + u : /^https:/.test(u || '') ? u : '');
    return { ...ad, headline: kv.headline || '', text: kv.description1 || kv.description || '', app: kv.appName || '', appId: kv.appId || '',
      img: img(kv.screenshot1) || img(kv.coverImage) || img(kv.image) || ad.img, icon: img(kv.appIconHighRes) };
  } catch { return ad; }
}
export const googleLink = (advId) => `https://adstransparency.google.com/advertiser/${advId}?region=US`;

// ---- matching a game to advertisers
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[™®©!:'’.,&\-–—()]/g, ' ').replace(/\b(inc|ltd|llc|limited|oy|gmbh|corp|corporation|co|sa|ab|pte|plc|games?|studios?|entertainment|interactive|mobile|the)\b/g, ' ').replace(/\s+/g, ' ').trim();
export const sameName = (a, b) => { const x = norm(a), y = norm(b); return !!x && !!y && (x === y || x.startsWith(y + ' ') || y.startsWith(x + ' ')); };
export const shortName = (name) => String(name || '').split(/\s[-–—:|]\s|[:|]/)[0].replace(/[™®©]/g, '').trim();
// the file name a lookup is saved under, data/ads-search/<key>.json
export const lookupKey = (q, dev = '') => `${q} ${dev}`.toLowerCase().replace(/[^\w]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 100);

// ---- a game's developer, for a lookup that came without one: the run's own data first ({ name, dev } rows),
// then its store page when the link is known, then a name search on the App Store and Steam. Public, no keys.
// Returns { dev, from } or { dev: '' }; never throws, so a lookup always goes on.
const getJSON = async (u) => { const r = await fetch(u, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(8000) }); if (!r.ok) throw new Error(r.status); return r.json(); };
async function steamDev(appid) {
  const d = (await getJSON(`https://store.steampowered.com/api/appdetails?appids=${appid}&filters=basic,developers,publishers`))?.[appid]?.data;
  return d?.publishers?.find(Boolean) || d?.developers?.find(Boolean) || '';
}
export async function devFor(name, { rows = [], url = '' } = {}) {
  const q = shortName(name);
  if (!q) return { dev: '' };
  const hit = rows.find((r) => r.dev && sameName(r.name, q));
  if (hit) return { dev: hit.dev, from: 'Game Scout data' };
  const tries = [];
  const ios = url.match(/apps\.apple\.com\/.*\bid(\d+)/), steam = url.match(/store\.steampowered\.com\/app\/(\d+)/);
  if (ios) tries.push(async () => ({ dev: (await getJSON(`https://itunes.apple.com/lookup?id=${ios[1]}`)).results?.[0]?.artistName || '', from: 'App Store' }));
  if (steam) tries.push(async () => ({ dev: await steamDev(steam[1]), from: 'Steam' }));
  tries.push(async () => {
    const r = (await getJSON(`https://itunes.apple.com/search?entity=software&limit=10&term=${encodeURIComponent(q)}`)).results || [];
    return { dev: r.find((x) => sameName(x.trackName, q))?.artistName || '', from: 'App Store' };
  });
  tries.push(async () => {
    const it = ((await getJSON(`https://store.steampowered.com/api/storesearch/?cc=us&l=en&term=${encodeURIComponent(q)}`)).items || []).find((x) => sameName(x.name, q));
    return { dev: it ? await steamDev(it.id) : '', from: 'Steam' };
  });
  for (const t of tries) { try { const r = await t(); if (r.dev) return r; } catch {} }
  return { dev: '' };
}

// Everything public about one game's ads: its Meta ads running now, its developer's Google ads, its TikTok top ads.
// With no browser, Meta is skipped (errors says so) and TikTok comes only from tiktokAds (data/ads.json).
// the Google side alone: the advertiser that matches the game or its developer, and its newest creatives
// (details: read each creative's preview for its text and pictures; the collector skips that)
export async function googleFor(q, dev = '', { details = true } = {}) {
  const seen = new Map();
  for (const t of [...new Set([dev, q].filter(Boolean))]) for (const a of await googleAdvertisers(t)) if (sameName(a.name, dev) || sameName(a.name, q)) seen.set(a.id, a);
  const advs = [...seen.values()].sort((a, b) => b.ads_max - a.ads_max);
  const top = advs[0];
  const ads = top ? await googleCreatives(top.id, 24) : [];
  if (details) for (let i = 0; i < ads.length; i += 6) (await Promise.all(ads.slice(i, i + 6).map(googleDetails))).forEach((x, j) => { ads[i + j] = x; });
  return top ? { advertisers: advs, name: top.name, id: top.id, ads_min: top.ads_min, ads_max: top.ads_max, link: googleLink(top.id), ads } : { advertisers: [] };
}
export async function adsFor({ name, dev = '' }, { tiktokAds = [], browser = true, details = true } = {}) {
  const q = shortName(name);
  const out = { q, name, dev, at: new Date().toISOString(), meta: null, google: null, tiktok: [], errors: [] };
  // Meta (a browser page) and Google (plain requests) at the same time
  const meta = !browser ? (out.errors.push('Meta: skipped (no headless browser)'), null) : (async () => {
    const m = await metaSearch(q);
    const mine = m.ads.filter((a) => sameName(a.adv, q) || (dev && sameName(a.adv, dev)));
    const others = m.ads.filter((a) => !mine.includes(a));
    const advs = [...new Set(mine.map((a) => a.adv))];
    out.meta = { link: m.link, total: m.total, advertisers: advs, ads: mine.sort((a, b) => (b.days ?? -1) - (a.days ?? -1)), other: others.length,
      oldest_days: mine.length ? Math.max(...mine.map((a) => a.days ?? 0)) : null, new_30d: mine.filter((a) => a.days != null && a.days <= 30).length };
  })().catch((e) => { out.errors.push(`Meta: ${e.message}`); });
  const google = googleFor(q, dev, { details }).then((g) => { out.google = g; }, (e) => { out.errors.push(`Google: ${e.message}`); });
  await Promise.all([meta, google]);
  out.tiktok = tiktokAds.filter((a) => sameName(a.brand, q) || (dev && sameName(a.brand, dev)));
  return out;
}

// keep a copy of a picture whose link will expire: out/img/ads/<file>, returned as a path relative to out/
// (the page's folder); '' when it can't be fetched or is not a picture.
export async function keep(url, file) {
  if (!/^https:\/\/[^\s"'<>]+$/.test(url || '')) return '';
  file = file.replace(/[^\w.-]/g, '_');
  const rel = `img/ads/${file}`;
  if (existsSync(`out/${rel}`)) return rel;
  try {
    const r = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(20000) });
    if (!r.ok || !/^image\//.test(r.headers.get('content-type') || '')) return '';
    mkdirSync('out/img/ads', { recursive: true });
    writeFileSync(`out/${rel}`, Buffer.from(await r.arrayBuffer()));
    return rel;
  } catch { return ''; }
}
