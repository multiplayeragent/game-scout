# What the output columns mean

Look at any file with `node "$S/query.mjs" out/<file>.csv --cols` (column list) and slice it with `--where`, `--sort`, `--limit`. Don't split the CSVs on commas yourself: text fields are quoted and contain commas.

**summary.csv** (Steam, one row): `releases` in the window, `hits` = games past `min_reviews` (the breakout line: 500 in a full run, 200 in a quick one), `hit_rate_pct`, `min_releases` (the fewest releases a tag or pair needs to be ranked), `self_published_hits`.

**combos.csv / tags.csv** (Steam): per tag pair / tag, `releases`, `hits`, `hit_rate_pct`, `vs_average` (rate ÷ the all-games rate; 2.0 = twice as likely to break out), `median_hit_reviews`, `hit_revenue` (estimated revenue of the breakouts). `broad` = yes marks wide genre words (RPG, Strategy, Simulation…) that are kept in the tag table but left out of pairs.

**hits.csv** (Steam breakouts): `team` is self-published / publisher / big publisher / unknown; `multiplayer` comes from the store's online modes; `est_revenue` = reviews × 30 × launch price × 0.65 (rough).

**genres.csv** (every platform × kind of game): `share_pct` of the platform's players (see "players" per platform in sources.md), `new_share_pct` = share of that going to games under 6 months old (blank where it means nothing: Poki has no dates; Steam in a quick run, where every game is under 6 months old), `growth_30d_pct` (Roblox only, from the biggest games' history), `multiplayer_pct` where the platform marks it. Groups are a rough mapping of each platform's genre names; Roblox's own styles ("Physics Sim", "Tycoon") are in roblox_styles.csv and are not group names.

**roblox_styles.csv**: Roblox's own genre label (genre_l2), top 20 by `players_now`, with `growth_30d_pct`, `new_share_pct`, the 3 biggest games in `top_json`. A group's growth in genres.csv can differ from its styles' growth, because it adds several styles together.

**roblox_games.csv**: every game read, with `players_now`, `visits`, `created`, `growth_30d_pct`/`growth_90d_pct` (only for the biggest games, which have history), `like_pct`, `max_players` (server size).

**rising.csv**: new and already big, for the stores only (Steam, Roblox, App Store, Google Play): `per_day` = the metric ÷ days since release; plus fast-growing Roblox games. New web games are in web.csv (`is_new` = yes).

**web.csv**: every browser-site game: `plays` (blank on Poki), `rating` as the site shows it, `likes`, `is_new`, `site_rank` (Poki). The `multiplayer` flag is each site's own label and is generous on some sites (CrazyGames marks many single-player games); check the game before relying on it.

**ios_games.csv** and **android_games.csv**: every game on the US App Store or Google Play charts read (top free, paid and grossing, for all games and for each game category). `chart` and `rank` are its best place (an all-games chart first); `move` is places gained on that same chart since the run on `vs_date` (about a week earlier; blank on a first run), and `new_on_charts` = yes when it was on none of the charts that run read. `top_free`/`top_grossing`/`top_paid` are all-games ranks. `countries` counts the 9 other countries (UK, CA, AU, DE, FR, JP, KR, BR, IN) whose all-games top free or grossing list it. `per_day` = ratings (App Store) or installs (Google Play) ÷ days since release. `iap_detail` is what an App Store top-grossing game sells (item and price, from its store page) or the Play in-app price range. `multiplayer` = the store description mentions online play, PvP, co-op, clans or similar (a guess from the text). App Store only: `ratings_now` (this version), `size_mb`, `langs`, `game_center`. Google Play only: `installs` (the count Play reports), `one_star_pct`, `ads`, `video`.

**ios_kinds.csv** and **android_kinds.csv**: one row per store game category. `size` = ratings (App Store) or installs (Play) of the games on its top free chart; `new_games`, `new_in_free`, `new_in_grossing` count games under 6 months old; `grossing_top10_age_yrs` is the median age of its top 10 grossing (old = the money is held by long-running games); `climbers` (10+ places up) and `entered` compare with `vs_date`; `top_*_json` name its leaders.

**platforms.csv**: what was read on each platform, how many games, and what its "players" number is.

**ideas.csv**: the shortlist as the dashboard shows it (built from data/ideas.json; edit that file, not this one). Concept fields are in `concept_json`, earlier versions in `history_json`. "Elsewhere" lists only platforms where the group has at least 1% of players.

**mobile_ideas.csv**: the mobile shortlist (built from data/mobile_ideas.json; edit that file). Same columns as ideas.csv plus `stores`; `combo` ends with the stores; `references` gives each game's store, chart place and ratings or installs.

**ads_games.csv** (ads/collect.mjs): one row per top mobile game looked up (the top grossing on each store, then the new games highest on the charts). `meta_ads` = ads running now on Meta from the game's own advertiser, among the `meta_phrase_total` ads whose text has the name as an exact phrase; `meta_oldest_days` = how long the oldest has run, `meta_new_30d` = how many started in the last 30 days (blank when Meta was not read: no headless browser). `google_ads` = the developer's ad count on Google as the range Google shows, `google_ads_max` its top, `google_last` the newest ad's last day shown, `google_video_pct` the share of video among its latest 24 ads. `tiktok_top_ads` = its ads on TikTok's top lists this run. `samples_json` = up to 4 Meta ads with a saved picture (`img`, a path under out/) and the Ad Library link.

**ads_tiktok.csv** (ads/collect.mjs, needs the headless browser): one row per ad on TikTok Creative Center's top game ads. `brand` and `title` as TikTok shows them; `game`/`game_url` = the chart game it matched by name (blank if none); `likes`, `comments`; `ctr_pct` = TikTok's click-through percentile (99 = top 1%); `budget` = TikTok's Low/Medium/High band; `objective` = the ad's goal (app installs, conversions…); `seconds` long; `seen_in` = the countries whose lists it was on; `countries` = how many countries it ran in; `lists` = which sorts it appeared in; `best_pos` its best place; `cover` = the saved picture (path under out/); `link` = its Creative Center page.

**data/ads-search/<key>.json** (ads/lookup.mjs): one game's lookup, `{ q, name, dev, at, meta: { total, advertisers, ads: [{ id, started, days, text, img, link }], oldest_days, new_30d, link }, google: { name, ads_min, ads_max, link, ads: [{ headline, text, app, format, first, last, img, img_local, link }] }, tiktok: [...], errors }`.

**data/daily.json** (cross/daily.mjs): the header's facts: one `panels` entry per platform (the new game with the most per day on Steam, Roblox and a store, the new web game with the most plays) and `stats` under it; `art` and `card` name the picture files when they were made.
