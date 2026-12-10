// PlayDrop: top, liked and new game lists, then each game's plays, views, likes, genre and publish date
// from its page.
// Usage: node portals/playdrop.mjs → data/playdrop.json + data/snapshots/playdrop-<date>.json (game pages cached 6 days)
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';

const UA = { 'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/130 GameScout research' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function html(url) {
  for (let i = 0; i < 4; i++) {
    let r; try { r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) }); } catch { await sleep(3000); continue; }
    if (r.ok) return r.text();
    if (r.status === 404) return null;
    await sleep(4000 * (i + 1));
  }
  return null;
}
// pass 'quick' to read the top ~150 games instead of ~500
const QUICK = process.argv[2] === 'quick';
const LISTS = [['top', 'top', QUICK ? 10 : 42], ['liked', 'liked', QUICK ? 2 : 8], ['new', 'new', QUICK ? 2 : 8]];
const games = new Map();
for (const [list, path, pages] of LISTS) {
  for (let p = 1; p <= pages; p++) {
    const h = await html(`https://www.playdrop.ai/apps/game/${path}?page=${p}`);
    if (!h) break;
    const slugs = [...new Set([...h.matchAll(/href="\/(@[^"/]+\/[^"/?#]+)"/g)].map((m) => m[1]))];
    if (!slugs.length) break;
    slugs.forEach((s, i) => {
      const e = games.get(s) || { slug: s, lists: {} };
      e.lists[list] = Math.min(e.lists[list] ?? 9999, (p - 1) * 12 + i + 1);
      games.set(s, e);
    });
    if (p % 10 === 0) console.log(list, p, games.size);
    await sleep(700);
  }
}
console.log('listed', games.size);

const cachePath = 'data/playdrop-details.json';
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath, 'utf8')) : {};
let n = 0;
for (const g of games.values()) {
  if (cache[g.slug] && Date.now() - cache[g.slug].t < 6 * 864e5) continue;
  const h = await html(`https://www.playdrop.ai/${g.slug}`);
  const eng = h?.match(/engagement\\":\{\\"likeCount\\":(\d+),\\"dislikeCount\\":(\d+),\\"viewCount\\":(\d+),\\"playCount\\":(\d+),\\"commentCount\\":(\d+),\\"remixCount\\":(\d+)/);
  const genres = h ? [...new Set([...h.matchAll(/\\"ref\\":\\"game-genre\/[^\\]+\\",\\"slug\\":\\"[^\\]+\\",\\"groupSlug\\":\\"game-genre\\",\\"displayName\\":\\"([^\\]+)\\"/g)].map((m) => m[1].replace(/ games$/, '')))] : [];
  const gameplay = h ? [...new Set([...h.matchAll(/\\"groupSlug\\":\\"core-gameplay\\",\\"displayName\\":\\"([^\\]+)\\"/g)].map((m) => m[1]))] : [];
  cache[g.slug] = { t: Date.now(), name: (h?.match(/<meta property="og:title" content="([^"]+)"/)?.[1] || h?.match(/<title>([^<|]+)/)?.[1] || g.slug.split('/')[1]).replace(/\s*[|–-]\s*PlayDrop.*$/i, '').replace(/^Play\s+/, '').replace(/\s+(Online\s*)?(Free|Online)$/i, '').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").trim(),
    likes: eng ? +eng[1] : null, dislikes: eng ? +eng[2] : null, views: eng ? +eng[3] : null, plays: eng ? +eng[4] : null, remixes: eng ? +eng[6] : null,
    genres, gameplay, published: h?.match(/\\"publishedAt\\":\\"([^\\]+)\\"/)?.[1] || '', mp: h ? /groupSlug\\":\\"[^\\]*\\",\\"displayName\\":\\"(Multiplayer|Co-op|PvP|Online|\d+ Players?|Local Multiplayer)/i.test(h) : false };
  if (++n % 25 === 0) { console.log('pages', n); writeFileSync(cachePath, JSON.stringify(cache)); }
  await sleep(600);
}
writeFileSync(cachePath, JSON.stringify(cache));
const at = new Date().toISOString();
const out = { at, games: [...games.values()].map((g) => ({ ...g, ...cache[g.slug], t: undefined })) };
mkdirSync('data/snapshots', { recursive: true });
writeFileSync('data/playdrop.json', JSON.stringify(out));
writeFileSync(`data/snapshots/playdrop-${at.slice(0, 10)}.json`, JSON.stringify(out));
console.log('saved', out.games.length, 'with plays', out.games.filter((g) => g.plays).length);
