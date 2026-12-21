// Kinds of game, and the focus that sub-reports use. One file for cross/analyze.mjs, query.mjs and the
// dashboard (build.mjs inlines it), so a game lands in the same kind everywhere.

// Claude's grouping of each platform's own genre names. Order matters: the first rule that matches wins.
export const RULES = [
  ['Horror & survival', /horror|surviv|zombie|escape|1 vs all|scary/i],
  ['Shooter', /shoot|fps|sniper|deathmatch|\bgun/i],
  ['Fighting & battle', /fight|battleground|brawl|\bpvp|arena|combat/i],
  ['Racing & driving', /racing|driv|\bcar\b|bike|vehicle|motor|drift|automobile/i],
  ['Sports', /sport|soccer|basket|football|golf|pool|tennis|baseball/i],
  ['Tycoon & idle', /tycoon|incremental|idle|clicker|merge|business/i],
  ['Strategy & tower defense', /strateg|tower|defen[cs]e|war\b|4x|rts/i],
  ['RPG & adventure', /rpg|role playing|role-playing|adventure|exploration|story|open world|dungeon|roguel/i],
  ['Board, card & casino', /board|card|casino|dice|chess|solitaire|mahjong|slots|poker|deckbuild/i],
  ['Puzzle & word', /puzzle|word|trivia|quiz|brain|match|logic|hidden object|sort/i],
  ['Simulation & roleplay', /sim|sandbox|physics|life|cooking|roleplay|avatar|dress|beauty|animal|girls|pet|farming|building|craft|crafting/i],
  ['Arcade & platformer', /arcade|obby|platform|runner|stickman|skill|music|rhythm|parkour|jump/i],
  ['Party & casual', /party|minigame|social|casual|family|kids|\.?io\b|two-player|2-player|coloring|childhood|educational|multiplayer/i],
  ['Action (mixed)', /action/i],
];
export const GROUPS = [...RULES.map(([g]) => g), 'Other'];
export const group = (text) => (RULES.find(([, re]) => re.test(text || '')) || ['Other'])[0];

// Steam tags that say nothing about the kind of game
export const STEAM_SKIP = /indie|singleplayer|casual|^action$|^adventure$|2d|3d|early access|free to play|soundtrack|atmospheric|colorful|cute|funny|pixel|anime|first-person|third person|multiplayer|co-op|online/i;
export const steamGroup = (tags) => group(tags.filter((x) => !STEAM_SKIP.test(x)).slice(0, 4).join(' '));
const splitTags = (s) => String(s || '').split(/\s*·\s*|\s*,\s*/).filter(Boolean);

// A focus is { kind: 'group' | 'tag' | 'word', value }. match(source, row, focus) says whether a row
// of one of the dashboard's files belongs to it. Files with no rule for a focus keep every row.
const has = (focus, ...texts) => texts.join(' ').toLowerCase().includes(String(focus.value).toLowerCase());
const hasTag = (focus, tags) => splitTags(tags).some((t) => t.toLowerCase() === String(focus.value).toLowerCase());
const MATCH = {
  hits: (r, f) => (f.kind === 'group' ? steamGroup(splitTags(r.tags)) === f.value : f.kind === 'tag' ? hasTag(f, r.tags) : has(f, r.name, r.tags, r.blurb)),
  tags: (r, f) => (f.kind === 'group' ? group(r.tag) === f.value : f.kind === 'tag' ? r.tag.toLowerCase() === f.value.toLowerCase() : has(f, r.tag)),
  combos: (r, f) => (f.kind === 'group' ? splitTags(r.combo.replace(/ \+ /g, ' · ')).some((t) => group(t) === f.value) : f.kind === 'tag' ? hasTag(f, r.combo.replace(/ \+ /g, ' · ')) : has(f, r.combo)),
  roblox_styles: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.style, r.group)),
  roblox_games: (r, f) => (f.kind === 'group' ? group(r.style) === f.value : has(f, r.name, r.style)),
  rising: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.genre, r.group)),
  web: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.genre, r.group)),
  ios_games: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.category, r.blurb)),
  android_games: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.category, r.blurb)),
  ios_kinds: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.category, r.group)),
  android_kinds: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.category, r.group)),
  ytp_games: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.genre, r.group, r.desc)),
  ytp_genres: (r, f) => (f.kind === 'group' ? r.group === f.value : true),
  genres: (r, f) => (f.kind === 'group' ? r.group === f.value : true),
  ideas: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.idea, r.combo, r.group, r.pitch)),
  roblox_ideas: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.idea, r.combo, r.group, r.pitch)),
  mobile_ideas: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.idea, r.combo, r.group, r.pitch)),
  ads_games: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.name, r.dev, r.group)),
  ads_tiktok: (r, f) => (f.kind === 'group' ? r.group === f.value : has(f, r.brand, r.title, r.game, r.group)),
};
export const FOCUS_KINDS = { group: 'Kind of game', tag: 'Steam tag', word: 'Search word' };
export const filterRows = (source, rows, focus) => (!focus || !MATCH[source] ? rows : rows.filter((r) => MATCH[source](r, focus)));
export const parseFocus = (s) => { const m = /^(group|tag|word):(.+)$/.exec(s || ''); return m ? { kind: m[1], value: m[2].trim() } : null; };
export const focusKey = (f) => (f ? `${f.kind}:${f.value}` : '');

// The headline numbers of one run, for the whole run or one focus. tables = { name: rows }.
export function totals(tables, focus) {
  const t = (n) => filterRows(n, tables[n] || [], focus);
  const sum = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
  const hits = t('hits'), rg = t('roblox_games'), web = t('web');
  const out = { steam_releases: null, steam_hits: hits.length, steam_rate: null, steam_revenue: sum(hits, 'est_revenue'),
    roblox_games: rg.length, roblox_players: sum(rg, 'players_now'), web_games: web.length, web_plays: sum(web, 'plays'),
    rising: t('rising').length, ideas: t('ideas').length, roblox_ideas: t('roblox_ideas').length };
  if (!focus) {
    const s = (tables.summary || [])[0] || {};
    Object.assign(out, { steam_releases: Number(s.releases) || null, steam_hits: Number(s.hits) || out.steam_hits, steam_rate: Number(s.hit_rate_pct) || null });
  } else if (focus.kind === 'tag') {
    const row = t('tags')[0];
    // the tag's own row counts every game carrying it; hits.csv lists only each game's top tags
    if (row) Object.assign(out, { steam_releases: Number(row.releases), steam_rate: Number(row.hit_rate_pct), steam_hits: Number(row.hits), steam_revenue: Number(row.hit_revenue) });
  }
  return out;
}
export const SOURCES = ['summary', 'combos', 'tags', 'hits', 'ideas', 'genres', 'rising', 'web', 'roblox_games', 'roblox_styles', 'roblox_ideas', 'top_steam', 'top_roblox', 'streamer_ideas', 'ios_games', 'ios_kinds', 'android_games', 'android_kinds', 'mobile_ideas', 'ads_games', 'ads_tiktok', 'ytp_games', 'ytp_genres', 'ytp_studios'];
