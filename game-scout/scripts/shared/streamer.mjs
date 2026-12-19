// "Would streamers play it?": one rubric for every idea and game the dashboard shows. Claude writes five parts,
// 0–10 each (references/concepts.md "Streamer score"); the score is their sum × 2 (0–100).
export const PARTS = [
  ['watch', 'Fun to watch', 'a viewer who just tuned in gets what is happening at a glance; it looks good and has spectacle'],
  ['moments', 'Clip moments', 'fails, surprises, chaos, comedy or near-misses that make clips and shorts'],
  ['chat', 'Chat can play', 'viewers can vote, join, sabotage or play along; or the streamer can play it with streamer friends'],
  ['fresh', 'New every stream', 'runs, random events or other players make each session different, so it holds up for many streams'],
  ['demand', 'Streaming demand', 'how this kind of game does on Twitch, YouTube and Kick right now: viewers, streamers, trend'],
];
export const RATINGS = [[80, 'Streamer magnet'], [65, 'Good for streams'], [50, 'Some streamers'], [0, 'Not a streaming game']];
export const rating = (s) => RATINGS.find(([min]) => s >= min)[1];

// { parts: {watch,…}, why } → { score, rating, parts, why }, or null
export function cleanStreamer(j) {
  if (!j || typeof j !== 'object' || !j.parts) return null;
  const parts = Object.fromEntries(PARTS.map(([k]) => [k, Math.max(0, Math.min(10, Math.round(Number(j.parts[k]) || 0)))]));
  const score = Object.values(parts).reduce((a, b) => a + b, 0) * 2;
  return { score, rating: rating(score), parts, why: String(j.why || '').slice(0, 600) };
}
// the four columns every scored row carries
export const streamerCols = (j) => { const s = cleanStreamer(j); return s ? { streamer: s.score, streamer_rating: s.rating, streamer_parts: JSON.stringify(s.parts), streamer_why: s.why } : { streamer: '', streamer_rating: '', streamer_parts: '', streamer_why: '' }; };
export const STREAMER_COLS = ['streamer', 'streamer_rating', 'streamer_parts', 'streamer_why'];
