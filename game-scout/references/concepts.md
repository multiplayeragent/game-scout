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
      "demand": 5, "gap": 4, "buildable": 5, "hook": 4, "mp_twist": 5
    }
  ]
}
```

- `id`: lowercase-with-hyphens, stable. The dashboard keys the user's picks and notes by it, so never rename an existing idea's id.
- `group`: one of the kinds of game in `out/genres.csv` (e.g. "Tycoon & idle", "Party & casual"), not a Roblox style or a Steam tag. It pulls in that group's numbers on the other platforms.
- `refs`: 2–4 games to look at. A plain string is looked up on Steam and gets its store link and screenshots. For games elsewhere, give `{ "name", "url" }` (from `roblox_games.csv`, `web.csv` or `rising.csv`).
- `version`, `parent`, `history`: managed by `scripts/ideas/iterate.mjs` (see SKILL.md). New ideas start at version 1 with no parent.
- Ranking is by total, then demand, then hook.

## Scores (1–5 each, total out of 25)

They are judgment, and the dashboard says so. Be consistent and honest: a 5 should be rare.

- **demand**: how strongly the data shows players want this (breakout rate, players, growth). 5 = several independent signals.
- **gap**: how open the space is. 5 = few releases or no multiplayer version; 1 = crowded with big names.
- **buildable**: can one person build the first build in a day? 5 = one screen, simple rules; 1 = needs content, networking physics or a big art budget.
- **hook**: does the shorts hook read in 3 seconds with the sound off?
- **mp_twist**: how much better is it with other people? 5 = the core loop depends on them.

## The quality bar

Before you finish, check every concept: Could someone start building from it without asking a question? Does the evidence quote at least two numbers from this run? Is the first build really a day? Is the hook something you can picture as a video frame? Would the user's stated focus (platform, audience, team size) rule it out? Cut or fix anything that fails.
