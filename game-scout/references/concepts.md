# Writing the shortlist

The shortlist is the point of the whole run: 6–10 complete game concepts, each one a game someone could start building tomorrow and test with a short video, and each one tied to numbers in this run's data. A genre label ("co-op roguelike") is not a concept. A concept has a name, a reason to exist, a loop, and a first build small enough for one day.

## Where ideas come from

Look for places where the data disagrees with itself or leaves a gap:

- A tag pair on Steam that breaks out far above the average rate, with few releases.
- A kind of game that is big or growing on one platform (Roblox, a web site) and thin on another.
- A Roblox style where most players are on games under 6 months old: newcomers can still win there.
- A new game that is already big (`rising.csv`, `web.csv` new games) whose core idea could be done differently: for friends, for one phone, in a browser, with a different theme.
- A single-player hit whose fun would double with friends (the multiplayer twist).

Prefer ideas that are cheap to test: one screen, one verb, readable in the first 3 seconds of a short. Mix safe bets (proven demand, modest gap) with one or two bolder ones, and say which is which in the evidence.

## Format: data/ideas.json

```json
{
  "ideas": [
    {
      "id": "lucky-stall",
      "version": 1,
      "idea": "Lucky Stall",
      "combo": "Gambling + Incremental",
      "group": "Tycoon & idle",
      "pitch": "Two or three sentences a friend would understand.",
      "concept": {
        "logline": "One line, under 15 words, that sells it.",
        "players": "1–4, online co-op",
        "session": "5–15 min runs, progress kept",
        "core_loop": ["Step one", "Step two", "Step three", "What brings you back to step one"],
        "multiplayer": "What other players change: shared resources, roles, versus, spectating. 'Not multiplayer' is allowed if it's honest.",
        "progression": "What grows between sessions.",
        "controls": "Input on the target device.",
        "art": "A look that one person can make: style, palette, camera.",
        "shorts_hook": "The 3-second moment that makes a stranger stop scrolling.",
        "first_build": ["The 3–5 things to build in one day to test the hook"],
        "later": ["What comes after the hook works"],
        "risks": ["What could kill it, honestly"]
      },
      "evidence": "The numbers that justify it, quoted from out/*.csv: rates, counts, growth, named games.",
      "refs": ["Steam game name", { "name": "A Roblox or web game", "url": "https://…" }],
      "demand": 5, "gap": 4, "buildable": 5, "hook": 4, "mp_twist": 5,
      "confidence": 40,
      "confidence_why": "One or two sentences: what makes a playable day-one build likely or unlikely to be worth more work.",
      "options": [
        { "name": "Short name of this way", "how": "What to build, in one or two sentences.", "why": "The evidence or reason for this way.", "confidence": 45 }
      ],
      "streamer": { "parts": { "watch": 7, "moments": 8, "chat": 6, "fresh": 7, "demand": 6 }, "why": "2–3 sentences: why streamers would pick it up or pass on it, with a number." }
    }
  ]
}
```

- `id`: lowercase-with-hyphens, stable. The dashboard keys the user's picks and notes by it, so never rename an existing idea's id.
- `group`: one of the kinds of game in `out/genres.csv` (e.g. "Tycoon & idle", "Party & casual"), not a Roblox style or a Steam tag. It pulls in that group's numbers on the other platforms.
- `options`: up to 10 different ways to build the concept (a different core action, audience, platform, theme or scope), the strongest first. Each is something one day could produce and a stranger could play. The dashboard gives each one a Prototype button.
- `confidence` (0–100): the chance that a one-day prototype of the idea turns out worth taking further. Each option has its own, moved up or down from the idea's by how strong its evidence is, how buildable it is in a day and how clear its hook is. They are judgment, like the scores; 50+ should be rare, and say why in `confidence_why`.
- `refs`: 2–4 games to look at. A plain string is looked up on Steam and gets its store link and screenshots. For games elsewhere, give `{ "name", "url" }` (from `roblox_games.csv`, `web.csv` or `rising.csv`).
- `version`, `parent`, `history`: managed by `scripts/ideas/iterate.mjs` (see SKILL.md). New ideas start at version 1 with no parent.
- `streamer`: the streamer score (see "Streamer score" below). Every idea in both shortlists gets one.
- Ranking is by total, then demand, then hook.

## The Roblox shortlist: data/roblox_ideas.json

When Roblox was collected, write 4–6 more ideas for Roblox players in `data/roblox_ideas.json`, in the same format as `data/ideas.json` (ids must differ from the main shortlist's). They show as their own section under the main shortlist, with the same buttons.

- Build them on what Roblox players play now: the kinds of game in `roblox_styles.csv` (players, 30-day change, the share going to games under 6 months old) and the new games already big in `roblox_games.csv` and `rising.csv`.
- The evidence quotes Roblox numbers. A plain-string ref is a game's name from `roblox_games.csv`: it gets the game's link, players now and icon.
- On Roblox every game is multiplayer, so `mp_twist` scores how much the other players make the moment.
- Prototypes are still browser games that test the hook: no Roblox code.

## The mobile shortlist: data/mobile_ideas.json

When mobile was collected, write 4–6 ideas for phones in `data/mobile_ideas.json`, in the same format as `data/ideas.json` plus one field, `stores`: `"iOS"`, `"Android"` or `"both"` (where the evidence comes from and where the idea fits best). Ids start with `mob-`. They show as their own section, "Mobile shortlist", with the same buttons.

- Build them on what is charting now: categories in `ios_kinds.csv` / `android_kinds.csv` where new games still reach top grossing (`new_in_grossing`, a young `grossing_top10_age_yrs`), few multiplayer games (`multiplayer_pct`), and games in `ios_games.csv` / `android_games.csv` that are new and high (`is_new`, `per_day`), climbing (`move`, `new_on_charts`) or charting in many countries (`countries`). A wave of look-alike new games (several tidy-up or sort games released the same month) is demand; none of them multiplayer is the gap. `ads_games.csv` says which of them are buying their place.
- The evidence quotes store numbers: chart and place, release date, ratings or installs a day, countries.
- A plain-string ref is a game's name exactly as in `ios_games.csv` or `android_games.csv`: it gets the store link, its place on the chart, its ratings (App Store) or installs (Google Play) and its store icon.
- Design for a phone: portrait, one thumb, touch controls, sessions of a few minutes, a first screen that plays without a tutorial. Prototypes are browser games built for a phone screen, easy to wrap for the App Store and Google Play later. `buildable` asks whether a first playable web version fits in a day.
- `mp_twist` scores how much playing with or against other people makes the moment; most chart hits are single-player, which is often the gap.

## Scores (1–5 each, total out of 25)

They are judgment, and the dashboard says so. Be consistent and honest: a 5 should be rare.

- **demand**: how strongly the data shows players want this (breakout rate, players, growth). 5 = several independent signals.
- **gap**: how open the space is. 5 = few releases or no multiplayer version; 1 = crowded with big names.
- **buildable**: can one person build the first build in a day? 5 = one screen, simple rules; 1 = needs content, networking physics or a big art budget.
- **hook**: does the shorts hook read in 3 seconds with the sound off?
- **mp_twist**: how much better is it with other people? 5 = the core loop depends on them.

## Streamer score

Every idea on the page, and every top-10 game, carries a "would streamers play it?" score. Write five parts, 0–10 each; `ideas/build.mjs` adds them up (× 2, so 0–100) and names the rating: 80+ Streamer magnet, 65–79 Good for streams, 50–64 Some streamers, below that Not a streaming game.

- **watch** (Fun to watch): a viewer who just tuned in gets what is happening at a glance; it looks good and has spectacle.
- **moments** (Clip moments): fails, surprises, chaos, comedy or near-misses that make clips and shorts.
- **chat** (Chat can play): viewers can vote, join, sabotage or play along; or the streamer can play it with streamer friends.
- **fresh** (New every stream): runs, random events or other players make each session different, so it holds up for many streams.
- **demand** (Streaming demand): how this kind of game does on Twitch, YouTube and Kick right now, from `data/streaming.json`.

Be strict: 9–10 only for what is among the best for that part today; a quiet single-player puzzle with no surprises is 2–4 on most parts. `why` names what makes streamers pick it up or pass on it, with a number where you have one (a similar game's Twitch viewers).

**The top-10 games** (`out/top_steam.csv`, `out/top_roblox.csv`): write `data/streamer-scores.json` as `{ "<the game's url from the csv>": { "parts": {…}, "why": "…" } }`, one per game. Look a game up on the web if you don't know it.

## Games streamers would play: data/streaming.json and data/streamer_ideas.json

**data/streaming.json**, this week's streaming numbers, from the web (TwitchTracker, SullyGnome, Streams Charts, news): `{ "at": "YYYY-MM-DD", "summary": "4–6 plain sentences with numbers: what is streamed most, what is rising, which small games broke out and why", "top": [{ "name": "category or game", "viewers": "average viewers or hours watched, with the period", "trend": "up|flat|down", "note": "one line" }], "sources": [{ "name", "url": "https://…" }] }`, with 10–15 rows in `top`. Say when a number comes from a secondary source.

**data/streamer_ideas.json**, 8–12 original game ideas made for streamers: `{ "ideas": [{ "id": "strm-<kebab-case>", "idea": "2–5 word title", "kind": "Co-op horror", "pitch": "2 sentences: what you do and why it is fun to watch", "evidence": "1–2 sentences with the streaming numbers behind it", "games": [{ "name", "url": "https://…", "platform", "note": "its streaming numbers" }], "streamer": { "parts": {…}, "why": "…" }, "options": [{ "name", "how", "why", "confidence" }], "concept": { … } }] }`. Each is buildable as a browser game in a day, multiplayer or chat-playable where it helps, with 2–4 streamed games it learns from (real links) and 3 ways to build it. `concept` is optional, the same fields as a shortlist idea. Ids start with `strm-`. No existing game's name, characters or art. The page lists them best score first in their own section, "Games streamers would play".

## The quality bar

Before you finish, check every concept: Could someone start building from it without asking a question? Does the evidence quote at least two numbers from this run? Is the first build really a day? Is the hook something you can picture as a video frame? Would the user's stated focus (platform, audience, team size) rule it out? Cut or fix anything that fails.
