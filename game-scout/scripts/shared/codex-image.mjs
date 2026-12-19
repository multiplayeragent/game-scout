// One image from the Codex CLI's built-in image tool: the ChatGPT image model on the user's own ChatGPT sign-in
// (no API key). Optional: without Codex, codexImage() returns false and callers go on without a picture.
// codexImage(prompt, outPng, { timeoutMin, log }) → true when outPng was written.
// The binary: CODEX_BIN, else the newest one the Codex desktop app installed (Windows), else `codex` on PATH.
// Codex sometimes writes its result and never exits, so the result file is the signal and the process is then stopped.
import { spawn } from 'node:child_process';
import { readFileSync, writeFileSync, mkdirSync, existsSync, copyFileSync, rmSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, delimiter } from 'node:path';
import { tmpdir } from 'node:os';

export function codexBin() {
  if (process.env.CODEX_BIN) return existsSync(process.env.CODEX_BIN) ? process.env.CODEX_BIN : null;
  const base = join(process.env.LOCALAPPDATA || '', 'OpenAI', 'Codex', 'bin');
  try {
    const found = readdirSync(base).map((d) => join(base, d, process.platform === 'win32' ? 'codex.exe' : 'codex')).filter((p) => existsSync(p));
    found.sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs);
    if (found[0]) return found[0];
  } catch {}
  const exts = process.platform === 'win32' ? ['.exe', '.cmd', ''] : [''];
  for (const d of String(process.env.PATH || '').split(delimiter).filter(Boolean)) for (const e of exts) if (existsSync(join(d, 'codex' + e))) return join(d, 'codex' + e);
  return null;
}

export function codexImage(prompt, outPng, { timeoutMin = 12, log = () => {} } = {}) {
  const bin = codexBin();
  if (!bin) { log('codex: not found (set CODEX_BIN or install the Codex CLI); no picture'); return Promise.resolve(false); }
  const work = join(tmpdir(), 'gs-codex-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7));
  return new Promise((done) => {
    rmSync(work, { recursive: true, force: true }); mkdirSync(work, { recursive: true });
    writeFileSync(join(work, 'schema.json'), JSON.stringify({ type: 'object', additionalProperties: false,
      properties: { path: { type: 'string' }, note: { type: 'string' } }, required: ['path', 'note'] }));
    const full = 'Generate ONE actual PNG with the built-in image_gen tool. No other agents, no code, no file edits, exactly one image. '
      + prompt + ' Original artwork only: no real logos, no trademarks, no existing game characters. '
      + 'Return the real generated file path. If image generation is unavailable return an empty path and explain.';
    const result = () => { try { const r = JSON.parse(readFileSync(join(work, 'result.json'), 'utf8')); return r.path && existsSync(r.path) ? r : null; } catch { return null; } };
    // a .cmd shim (npm's global install on Windows) only runs through the shell, so its arguments are quoted
    const shell = /\.cmd$/i.test(bin);
    const q = (a) => (shell && /[\s"]/.test(a) ? `"${a.replace(/"/g, '')}"` : a);
    const args = ['exec', '--skip-git-repo-check', '--ephemeral', '--sandbox', 'workspace-write', '--json',
      '--output-schema', join(work, 'schema.json'), '-o', join(work, 'result.json'), '-c', 'model_reasoning_effort=low', '--disable', 'multi_agent', '-'].map(q);
    let p;
    try { p = spawn(shell ? q(bin) : bin, args, { cwd: work, windowsHide: true, shell }); } catch (e) { log('codex: ' + e.message); done(false); return; }
    let out = ''; p.stdout.on('data', (d) => (out += d)); p.stderr.on('data', (d) => (out += d));
    p.stdin.on('error', () => {}); p.stdin.end(full);
    let ended = false;
    const finish = (why) => {
      if (ended) return; ended = true; clearTimeout(kill); clearInterval(watch);
      writeFileSync(join(work, 'codex.log'), out);
      const r = result();
      if (r) { mkdirSync(dirname(outPng), { recursive: true }); copyFileSync(r.path, outPng); }
      else log(`codex image failed (${why}); see ${join(work, 'codex.log')}`);
      try { p.kill(); } catch {}
      done(!!r);
    };
    const kill = setTimeout(() => finish('timeout'), timeoutMin * 60 * 1000);
    const watch = setInterval(() => { if (result()) setTimeout(() => finish('result'), 1500); }, 2000);
    p.on('error', () => finish('spawn error'));
    p.on('close', (code) => finish('exit ' + code));
  });
}
