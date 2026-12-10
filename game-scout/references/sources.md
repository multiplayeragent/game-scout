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
| PlayDrop | `portals/playdrop.mjs` | plays | Top, Liked and New game lists, then each game page (plays, views, likes, genre, publish date) | Small numbers: most games are under 20K plays. Many games are AI-made; names can copy famous games. |

## Sites checked and left out (as of December 2026)

Gamealia, Cassette, AsobiAI and Klyo publish real numbers but have only a few hundred to a few thousand plays in total. Open Web Arcade, Arcade.fun, Zadely, hocus.games, Snackturn, ArcadeIndex and FoolFish show no popularity numbers. YouGame shows plays and ratings, but its own games are small (its mods are bigger). Any of them can be added later with `add-a-source.md` if they grow.

## Paid data, if the user wants more

Free sources cover what players do now. Paid tools add estimated revenue and downloads: Gamalytic (Steam, free tier, then about $25–75 a month), Appfigures (mobile, free for a few apps, then about $69–150 a month), and Sensor Tower or AppMagic (mobile, quote-based, from hundreds to thousands a month). Prices change; check before quoting them.
