# Game Scout

A skill for Claude that does market research before you build a game. It reads what players are playing right now on Steam, Roblox, the App Store, Google Play and the big browser game sites, and the ads the top mobile games run on TikTok, Meta and Google, finds the kinds of games that are growing or breaking out, writes a shortlist of complete game concepts you could prototype in a day, and gives you your own research dashboard: one HTML file with filters, sortable tables and a notes box on every concept to iterate on it with Claude.

Every source is free and public. No accounts, API keys or logins.

Watch the video: [The New Rules of Indie Game Development](https://youtu.be/g7a0_Sn-0gI). Read the guide: [How to validate a game idea](https://multiplayeragent.com/guides/validate-a-game-idea).

## What you get

- **The shortlist:** 6–10 full game concepts, each with a core loop, how the multiplayer works, progression, controls, look, the 3-second hook for a short, a first build small enough for one day, risks, the numbers behind it, and screenshots of the games to look at.
- **Steam:** which tag pairs break out most often, a map of crowded and open tags, and every breakout game with estimated revenue.
- **Roblox:** the top 20 kinds of game by players online now, how each changed over 30 days, and every game on Roblox's discovery lists.
- **Mobile:** the App Store and Google Play each get their own section: the US top free, paid and grossing charts for all games and every game category, the all-games charts in 9 more countries, each game's ratings or installs, release and update dates, price, in-app purchases and ads, which games climbed or entered the charts since the last run, and which categories new games still break into.
- **Web:** CrazyGames, Y8, Playgama, PlayDrop and Poki, with the new games that are already big.
- **YouTube Playables:** every game in YouTube's Playables catalog with its plays, genre, studio and publish date: which genres and studios get the plays, how much goes to games from the last 90 days, and which new games pull the most plays a day.
- **Today's breakouts, at the top:** the fastest new game on Steam, Roblox, mobile and the web sites, with its numbers, over one painted picture (made with the Codex CLI on your own ChatGPT sign-in, optional), and a card you can save and share.
- **Mobile shortlist:** 4–6 ideas for phones from what is charting on the App Store and Google Play, with the chart games behind each one, built as portrait, one-thumb browser games that can be wrapped for the stores later.
- **Ads:** TikTok's own list of its top game ads (likes, click-through and budget bands, ad goal, countries), the ads the top mobile games run on Meta right now and how long they have run, and each developer's Google ad count. Each top game also gets a clone count: its type, the earlier game the type comes from (Kingshot: kingdom defense, from Thronefall), and how many App Store and Steam games share that core loop, judged by Claude, with how many are big and how many came out this year. Look up any game's ads from the page: a saved lookup shows Meta, Google and TikTok side by side; otherwise the button copies a prompt for Claude to run it.
- **Iterate from the page:** write notes on a concept, then copy a prompt to rewrite it, make 3 variants, or build a playable prototype.
- **Games are links:** every game a concept names links to its store page, with a hover card (thumbnail, platform, numbers). Every other link shows a card too, built from its row on the page, and a game's card has a button for its ads.
- **Runs by day:** each run keeps its own page; the bar at the top steps back and forward between runs, and each concept says whether its numbers still hold since the compared run.
- **Confidence and ways to build it:** every concept shows a confidence score (the chance a one-day prototype is worth taking further) and up to 10 ways to build it, each with its own score and a Prototype button. Each prototype gets its own folder and stays on your computer until you ask for a public link. Its line on the page shows whether it is building, playable or blocked, a Play it link, verdict buttons (Undecided, Advance, Kill), a box to type or say what to change, and a Get public link button that publishes it with full analytics; Next round sends your new notes to the same folder.
- **Has this game been made? Make it.** Type a game or an idea, add video links if you have them, and copy the prompt: Claude watches the videos (frames and a transcript, with yt-dlp and ffmpeg), searches this run's data and the web, and answers with a verdict (made, similar, not found), how crowded it is, whether the market wants it, and the closest games with links. Make it does the same and builds the game. Every question stays on the page as a dropdown with a box for follow-ups.
- **Games streamers would play.** Every shortlist idea and top-10 game carries a streamer score out of 100 (fun to watch, clip moments, chat can play, new every stream, streaming demand, 0–10 each) with the reasons. A section of its own lists ideas made for streamers, best score first, under this week's Twitch numbers, each with ways to build it and a Prototype button.
- **Prototype from any game.** Every game's hover card and each headline panel has "Build a prototype from it": it copies a prompt that has Claude study the game, then build an original one-day multiplayer game on its core loop. These prototypes get their own list, with the same Next round, verdict and public-link buttons.
- **Tonight's builds.** Under each prototype's Next round, Add to tonight's builds queues that round instead of building it now; a nightly job (`night.mjs schedule` prints it) builds the queue one game at a time while you sleep.
- **Top 10 to prototype, by the numbers:** a fixed formula per platform (demand, momentum, how many similar games there are, how often they break out), with a verdict per game (open, crowded, saturated) and, under it, the popular games whose kind is saturated.
- **Run history:** every run is kept. Compare any two: each headline number shows its change, and a "What changed" section lists the kinds of game that grew or shrank and the games new to the lists.
- **Sub-reports:** narrow the whole page to one kind of game, Steam tag or search word, see its numbers across runs, save it, and copy a prompt that has Claude write it up.
- **Light, dark or auto**, remembered by your browser.

## Install

You need [Node.js](https://nodejs.org) 18 or newer.

**Claude Code:** copy the `game-scout` folder into `~/.claude/skills/` (for all your projects) or into `.claude/skills/` inside a project.

```bash
git clone https://github.com/multiplayeragent/game-scout.git
cp -r game-scout/game-scout ~/.claude/skills/
```

Other agents that read skill folders (a `SKILL.md` with scripts beside it) can use the same folder.

### Optional extras

The skill needs nothing else, but two extras add to the page:

- **Playwright** (a headless browser, about 150 MB) reads TikTok's top ads and Meta's Ad Library, and renders the shareable daily card. Without it the Ads section has Google's numbers only. To add it, in the skill's `scripts` folder: `npm i playwright && npx playwright install chromium`.
- **The Codex CLI** paints the picture at the top of the page, with your own ChatGPT sign-in (no API key). Without it the header shows the numbers on a plain background. If `codex` is not on your PATH, set `CODEX_BIN` to it.

## Use it

Ask Claude something like:

- "What kind of game should I build next? Use Game Scout."
- "Run a full Game Scout scan, I want to make a co-op game for Steam."
- "What's growing on Roblox right now? Give me 5 game ideas I could prototype this week."
- "Refresh my Game Scout data and tell me what changed since last week."
- "Write me a Game Scout sub-report on idle games."
- "What ads is Royal Match running? Use Game Scout."

A quick run takes about 40 minutes the first time; a full run (a year of Steam releases and every list page) about 3 hours. Reruns within a few days reuse cached details and are much faster, and each run is kept in its own dated folder so you can see trends.

## Add your own sources

The dashboard is yours to extend. `game-scout/references/add-a-source.md` shows how to add any site with public numbers; the analysis and the page pick it up automatically.

## Credits and notes

- Roblox player history: [RoWatcher (rowatcher.com)](https://rowatcher.com), CC BY 4.0.
- Steam details: the Steam store and [SteamSpy](https://steamspy.com).
- The collectors are deliberately slow and polite to the sites they read. Please keep them that way.
- The concept scores are Claude's judgment, not data, and the dashboard says so.
- Ads come from TikTok Creative Center (page 1 of each top-ads list, last 180 days), Meta's Ad Library and Google's Ads Transparency Center, all public. TikTok's own Ad Library needs a captcha and is skipped. Ad video links expire within hours, so the page keeps a picture of each ad and links to its page; it does not play the videos itself.

Made by [Multiplayer Agent](https://multiplayeragent.com). Built a concept you like? Multiplayer Agent makes a browser game online multiplayer without writing a server.

## License

MIT
