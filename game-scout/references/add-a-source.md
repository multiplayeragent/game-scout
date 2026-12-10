# Adding a source

Any platform with public numbers can join: another browser game site, a store chart, a jam's results page, the user's own game analytics export. A new source needs three small pieces. After that, the analysis, the heatmaps and the web games table include it without any change to the page.

## 1. A collector: scripts/<area>/<name>.mjs

Run from the workspace like the others. It should:

- Read a list (top, trending, new) and, if the list has no numbers, each game's page or API for them.
- Wait between requests (700–1500 ms), retry with growing pauses on 429/5xx, and use `AbortSignal.timeout(20000)` on each fetch so a stuck request can't hang the run.
- Cache per-game details in `data/<name>-details.json` and skip anything fetched in the last 6 days, so reruns are fast and gentle.
- Write `data/<name>.json` as `{ "at": "<ISO time>", "games": [ … ] }` and a dated copy in `data/snapshots/<name>-<YYYY-MM-DD>.json`.
- Exit non-zero on a real failure, so `run.mjs` can report it.

`portals/playgama.mjs` (a JSON API) and `portals/playdrop.mjs` (HTML pages) are short examples to copy.

## 2. A block in scripts/cross/analyze.mjs

Next to the other platform blocks, read your file and push one row per game into `rows`, then one entry into `platforms`:

```js
const mine = read('data/mysite.json');
if (mine) {
  for (const g of mine.games) {
    if (!g.plays) continue;
    rows.push({
      platform: 'MySite',              // the name shown everywhere
      name: g.name, url: g.url,
      genre: g.genre || '',           // the site's own genre words
      group: group(g.genre || ''),    // the shared "kind of game" grouping
      metric: g.plays,                // the number that means "players" here
      released: g.date || '', age: g.date ? ageDays(g.date) : null,
      mp: g.multiplayer ? 'yes' : 'no', by: g.dev || '',
      likes: g.likes, rating_text: g.rating ? `${g.rating}/5` : '',  // optional, shown in the web table
      is_new: g.isNew,                 // optional: true/false; otherwise "new" = made in the last 60 days
    });
  }
  platforms.push({ platform: 'MySite', games: mine.games.length, metric: 'total plays', source: 'What was read, in one line', at: mine.at });
}
```

A platform that isn't one of the stores (Roblox, App Store, Google Play, Steam) is treated as a web site: it gets its own column in the web heatmap and its games appear in the web table, with a site filter.

If its genre words land in "Other" too often, add words to the `RULES` regexes at the top of the file.

## 3. A step in scripts/run.mjs

Add `['web', '<area>/<name>.mjs', []]` (or a new group name) to `STEPS`, so the source runs with the rest and `--only`/`--skip` work for it.

## Check

Run the collector alone from the workspace, then `node "$S/cross/analyze.mjs"` and `node "$S/dashboard/build.mjs"`, and open the page: the new site should appear in the header's platform list, the web heatmap and the site filter.
