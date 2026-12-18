// Watch a video the way Claude Code can: frames it can look at, and a transcript it can read.
//   node <skill>/scripts/watch.mjs <video link or file> <out folder> [--frames N]
// Writes into the out folder:
//   WATCH.md          title, length, source, the transcript with times, and the list of frames with their times
//   frame-001.jpg …   stills spread evenly through the video (default: one every 2 seconds, 12 to 60 of them)
//   video.mp4         the video (links only; a local file is read where it is)
// The transcript comes from the video's own subtitles when it has them; otherwise from the audio with
// whisper (ffmpeg's whisper filter and a whisper.cpp model, downloaded once to ~/.cache/game-scout/).
// Needs yt-dlp (for links) and ffmpeg/ffprobe on PATH.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync, createWriteStream, renameSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve, relative } from 'node:path';
import { homedir } from 'node:os';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

const args = process.argv.slice(2);
const fi = args.indexOf('--frames'); const want = fi >= 0 ? Number(args.splice(fi, 2)[1]) : 0;
const [src, outArg] = args;
if (!src || !outArg) { console.error('usage: watch.mjs <video link or file> <out folder> [--frames N]'); process.exit(1); }
const out = resolve(outArg); mkdirSync(out, { recursive: true });
const run = (cmd, a, opt = {}) => spawnSync(cmd, a, { encoding: 'utf8', maxBuffer: 64e6, windowsHide: true, ...opt });
const t = (s) => { s = Math.round(s); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

// 1. the video
let video, info = {};
if (/^https?:\/\//i.test(src)) {
  const r = run('yt-dlp', ['--no-playlist', '-f', 'bv*[height<=720]+ba/b[height<=720]/bv*+ba/b', '--merge-output-format', 'mp4',
    '--write-info-json', '-o', join(out, 'video.%(ext)s'), src]);
  // subtitles on their own: a site refusing them must not stop the video
  run('yt-dlp', ['--no-playlist', '--skip-download', '--write-subs', '--write-auto-subs', '--sub-langs', 'en,en-US,en-GB,en-orig', '--sub-format', 'vtt',
    '-o', join(out, 'subs.%(ext)s'), src]);
  video = readdirSync(out).map((f) => join(out, f)).find((f) => /video\.(mp4|webm|mkv|mov)$/i.test(f));
  if (!video) { console.error('Could not download the video:\n' + (r.stderr || r.stdout).slice(-1500)); process.exit(2); }
  try { info = JSON.parse(readFileSync(join(out, 'video.info.json'), 'utf8')); } catch {}
} else {
  video = resolve(src);
  if (!existsSync(video)) { console.error('No such file: ' + video); process.exit(1); }
}
const dur = Number(run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', video]).stdout) || Number(info.duration) || 0;
if (!dur) { console.error('Could not read the video length (is it a video?)'); process.exit(2); }

// 2. frames, spread evenly
const n = Math.max(1, Math.min(200, want || Math.max(12, Math.min(60, Math.round(dur / 2)))));
const r2 = run('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vf', `fps=${n}/${dur},scale='min(960,iw)':-2`, '-frames:v', String(n), '-q:v', '4', join(out, 'frame-%03d.jpg')]);
const frames = readdirSync(out).filter((f) => /^frame-\d+\.jpg$/.test(f)).sort();
if (!frames.length) console.error('No frames came out: ' + r2.stderr.slice(-800));

// 3. transcript: subtitles first, else whisper
const lines = [];
const vtt = readdirSync(out).find((f) => f.endsWith('.vtt'));
if (vtt) {
  let last = '';
  for (const block of readFileSync(join(out, vtt), 'utf8').split(/\r?\n\r?\n/)) {
    const m = block.match(/(\d+):(\d+):(\d+)\.\d+ -->/); if (!m) continue;
    const text = block.split(/\r?\n/).filter((l) => !l.includes('-->') && !/^(WEBVTT|Kind:|Language:)/.test(l)).join(' ').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
    if (!text || text === last) continue; last = text;
    lines.push(`[${t(+m[1] * 3600 + +m[2] * 60 + +m[3])}] ${text}`);
  }
}
let how = vtt ? 'the video\'s subtitles' : '';
if (!lines.length) {
  const hasAudio = run('ffprobe', ['-v', 'error', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', video]).stdout.trim();
  if (hasAudio) {
    const model = await whisperModel();
    if (model) {
      const srt = join(out, 'transcript.srt');
      // run in the out folder with relative paths: a drive letter's colon breaks ffmpeg's filter syntax
      const rel = relative(out, model).replace(/\\/g, '/');
      const r3 = run('ffmpeg', ['-y', '-loglevel', 'error', '-i', video, '-vn', '-af', `whisper=model=${rel}:language=auto:queue=10:destination=transcript.srt:format=srt`, '-f', 'null', '-'], { timeout: 20 * 60e3, cwd: out });
      if (existsSync(srt)) {
        for (const block of readFileSync(srt, 'utf8').split(/\r?\n\r?\n/)) {
          const m = block.match(/(\d+):(\d+):(\d+),\d+ -->/); if (!m) continue;
          const text = block.split(/\r?\n/).slice(2).join(' ').trim();
          if (text) lines.push(`[${t(+m[1] * 3600 + +m[2] * 60 + +m[3])}] ${text}`);
        }
        how = 'whisper, from the audio';
      } else console.error('whisper gave no transcript: ' + r3.stderr.slice(-800));
    }
  } else how = 'none: the video has no sound';
}

async function whisperModel() {
  const dir = join(homedir(), '.cache', 'game-scout'), f = join(dir, 'ggml-base.bin');
  if (existsSync(f) && statSync(f).size > 1e8) return f;
  mkdirSync(dir, { recursive: true });
  console.error('Downloading the whisper model once (about 150 MB)…');
  try {
    const res = await fetch('https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-base.bin');
    if (!res.ok) throw new Error('HTTP ' + res.status);
    await pipeline(Readable.fromWeb(res.body), createWriteStream(f + '.part'));
    renameSync(f + '.part', f);
    return f;
  } catch (e) { console.error('No transcript: could not get the whisper model (' + e.message + ')'); return null; }
}

// 4. WATCH.md
const step = dur / frames.length;
writeFileSync(join(out, 'WATCH.md'), `# ${info.title || src}

- Source: ${info.webpage_url || src}${info.uploader ? `\n- By: ${info.uploader}` : ''}
- Length: ${t(dur)}
- Frames: ${frames.length} stills, one every ${step.toFixed(1)} s (look at them with the Read tool)
- Transcript: ${lines.length ? how : how || 'none'}
${info.description ? `\n## Description\n\n${String(info.description).slice(0, 1500)}\n` : ''}
## Transcript

${lines.join('\n') || '(none)'}

## Frames

${frames.map((f, i) => `- ${f} at ${t((i + 0.5) * step)}`).join('\n')}
`);
console.log(`${join(out, 'WATCH.md')}: ${frames.length} frames, ${lines.length} transcript lines (${how || 'no transcript'}), ${t(dur)}`);
