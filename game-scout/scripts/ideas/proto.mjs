// Record a prototype's state, so the dashboard shows it beside the way to build the idea it came from.
// Run from the workspace:
//   node "$S/ideas/proto.mjs" <idea id | ask-<question id> | game-<slug>> <way number, 1-10> --dir <prototype folder> [--status building|playable|blocked]
//        [--link https://…] [--note "one line"] [--round N]
//   A prototype built from a game on the page ("Build a prototype from it") uses game-<slug> way 1, and the first record
//   also takes --name "<game>" [--platform <platform>] [--url https://…], so the page can list it.
// Writes data/prototypes.json: { "<idea id>": { "<way>": { dir, status, link, note, round, at } } }.
// The folder is kept relative to the workspace; the page shows only its name.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { relative, resolve } from 'node:path';

const args = process.argv.slice(2);
const flag = (k) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : undefined; };
const [id, way] = args.filter((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'));
const n = Number(way);
if (!id || !(n >= 1 && n <= 10)) { console.error('usage: proto.mjs <idea id> <way 1-10> --dir <folder> [--status …] [--link …] [--note …] [--round N]'); process.exit(1); }

const ideas = ['data/ideas.json', 'data/roblox_ideas.json', 'data/mobile_ideas.json'].flatMap((f) => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')).ideas || [] : []));
const asks = existsSync('data/asks.json') ? JSON.parse(readFileSync('data/asks.json', 'utf8')) : [];
const strm = existsSync('data/streamer_ideas.json') ? JSON.parse(readFileSync('data/streamer_ideas.json', 'utf8')).ideas || [] : [];
const isGame = /^game-[\w-]{1,59}$/.test(id);
if (!isGame && !ideas.some((x) => x.id === id) && !asks.some((a) => 'ask-' + a.id === id) && !strm.some((x) => x.id === id)) { console.error(`no idea "${id}" in data/ideas.json, data/roblox_ideas.json, data/mobile_ideas.json, data/streamer_ideas.json or data/asks.json (ask-<id>)`); process.exit(1); }
const status = flag('status');
if (status && !['building', 'playable', 'blocked'].includes(status)) { console.error('--status must be building, playable or blocked'); process.exit(1); }
const link = flag('link');
if (link && !/^https:\/\//.test(link)) { console.error('--link must be an https address'); process.exit(1); }

const path = 'data/prototypes.json';
const all = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
const prev = all[id]?.[n] || {};
const dir = flag('dir') ? relative(resolve('.'), resolve(flag('dir'))).replace(/\\/g, '/') : prev.dir;
if (!dir) { console.error('--dir is needed the first time'); process.exit(1); }
const gUrl = flag('url');
if (gUrl && !/^https:\/\//.test(gUrl)) { console.error('--url must be an https address'); process.exit(1); }
const game = isGame ? { name: flag('name') || prev.game?.name || '', platform: flag('platform') ?? prev.game?.platform ?? '', url: gUrl || prev.game?.url || '' } : undefined;
if (isGame && !game.name) { console.error('--name "<game>" is needed the first time for a game-<slug> prototype'); process.exit(1); }
const next = { ...prev, ...(game ? { game } : {}), dir, status: status || prev.status || 'building', link: link || prev.link || '', note: flag('note') ?? prev.note ?? '',
  round: Number(flag('round')) || prev.round || 1, at: new Date().toISOString() };
all[id] = { ...(all[id] || {}), [n]: next };
mkdirSync('data', { recursive: true });
writeFileSync(path, JSON.stringify(all, null, 2) + '\n');
console.log(`${id} way ${n}: ${next.status}${next.link ? ' · ' + next.link : ''} (round ${next.round}, ${dir})`);
