# Sources

Every source is free and public. Read this when a number looks odd, a collector fails, or the user asks where something comes from.

| Area | Script | What "players" means | Where it comes from | Limits and quirks |
|---|---|---|---|---|
| Steam | `steam/collect.mjs [days]` | reviews (a game past the review line is a "breakout") | Steam store search, newest first: name, date, price, review count, tag ids; Steam's tag list | Steam answers 429 every ~30 pages; the script waits and resumes from `data/steam-releases.partial.json`. A year is ~30k games and ~45 min. |
| Steam | `steam/enrich.mjs [minReviews]` | | Steam store app details (developer, publisher, modes, launch price) and SteamSpy (playtime, concurrent players) for games past the line | ~1.5 s per game; cached. |
| Steam | `steam/analyze.mjs [minReviews]` | | | Revenue estimate = reviews × 30 copies × launch price × 0.65. Pairs and tags need a minimum number of releases (40 for a year, scaled down for shorter windows). |
| Roblox | `roblox/collect.mjs` | players online now | Roblox's own discovery lists (top playing, trending, up-and-coming, fun with friends, top revisited) for 4 devices × 8 countries, then the public games API (players, visits, created, genre, server size, votes) | About 900 games. The details API rate-limits; the script backs off. A game's "created" date can be older than its launch. |
| Roblox | `roblox/history.mjs [count]` | 30/90-day change in players | RoWatcher (rowatcher.com) daily player history, CC BY 4.0: credit "RoWatcher (rowatcher.com)" | About 60 calls a minute; the script follows Retry-After. |
| App Store | `mobile/apple.mjs` | rating count (Apple shows no downloads) | Apple's chart feeds (US top free and top grossing per game category) and the public lookup API | Two categories are always empty. Charts are shaped by ad spend. |
| Google Play | `mobile/play.mjs [perChart]` | installs (Play's install bracket) | Play charts per game category and each app's page, via the google-play-scraper package | Details for ~2,500 apps take a while; cached 6 days. |
| CrazyGames | `portals/collect.mjs` | total plays | Page data on the home, Hot, New, Updated and category pages | |
| Poki | `portals/collect.mjs` | rank weight (1000 ÷ rank) | Home page order and category pages | Poki shows no play counts, so it is ranked by position only. |
| Y8 | `portals/y8.mjs` | total plays | Popular, New and Multiplayer lists, then each game page's structured data (plays, rating, likes) | ~700 games at 0.7 s each on a first run; cached 6 days. |
| Playgama | `portals/playgama.mjs` | total plays | Playgama's public catalog API: Top, Trending, Fastest-growing and New lists, then each game's info (plays, likes, rating, players in the last 7 days) | The 24-hour play counter is often 0; don't rely on it. |
| YouTube Playables | `portals/ytplayables.mjs` | plays | Every game in the Playables catalog (youtube.com/playables, Browse, A to Z) with plays, genre, developer, publisher, publish date and description from each game's card | YouTube rounds plays (1.6M), so a week's change on a big game can read as 0. Plays count every play since launch, including YouTube's own promotion on Home. One studio can list many near-identical games. |
| PlayDrop | `portals/playdrop.mjs` | plays | Top, Liked and New game lists, then each game page (plays, views, likes, genre, publish date) | Small numbers: most games are under 20K plays. Many games are AI-made; names can copy famous games. |
| Ads: TikTok | `ads/collect.mjs [games] [countries]` | likes, click-through band, budget band | TikTok Creative Center "Top Ads" for the game industry, through a headless browser (its API wants headers the page signs) | Page 1 only (more needs a login), up to 20 ads per call, the last 180 days, 4 sorts × 3 ad goals per country. It answers "too many requests" after about 30 quick calls; the script waits 15, 30, 60 s and goes on. Needs Playwright. |
| Ads: Meta | `ads/collect.mjs`, `ads/lookup.mjs` | ads running now, days running | Meta Ad Library page (US, active ads), searched for the game's name as an exact phrase, read through a headless browser | Exact-phrase keyword match: ads from other advertisers that mention the name are counted apart; only the game's own advertiser (by name, or the developer's) counts. About 3 screens of results per search. Needs Playwright. |
| Ads: Google | `ads/collect.mjs`, `ads/lookup.mjs` | ads shown | Google Ads Transparency Center's own search calls, plain HTTP (no browser): the advertiser matching the game or developer, its ad count and its latest 24 ads with their text and first and last day shown | Ad counts are ranges (Google shows "100–200"). An advertiser is matched by name, so a developer with an unusual legal name can be missed; pass `--dev`. |
| Header picture | `cross/daily.mjs` | | The Codex CLI's image tool, on the user's own ChatGPT sign-in (optional) | Original scenes only, never real game art; the numbers are drawn by the page, not painted. |

TikTok's own Ad Library (library.tiktok.com) needs a captcha, so it is skipped. Ad video links from TikTok and Meta expire within hours, so the page shows saved pictures and links to each ad's page, where it plays.

## Sites checked and left out (as of December 2026)

Gamealia, Cassette, AsobiAI and Klyo publish real numbers but have only a few hundred to a few thousand plays in total. Open Web Arcade, Arcade.fun, Zadely, hocus.games, Snackturn, ArcadeIndex and FoolFish show no popularity numbers. YouGame shows plays and ratings, but its own games are small (its mods are bigger). Any of them can be added later with `add-a-source.md` if they grow.

## Paid data, if the user wants more

Free sources cover what players do now. Paid tools add estimated revenue and downloads: Gamalytic (Steam, free tier, then about $25–75 a month), Appfigures (mobile, free for a few apps, then about $69–150 a month), and Sensor Tower or AppMagic (mobile, quote-based, from hundreds to thousands a month). Prices change; check before quoting them.
