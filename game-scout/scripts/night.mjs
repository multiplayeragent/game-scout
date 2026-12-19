// Tonight's builds: prototype rounds queued from the dashboard, built overnight one at a time.
// Run from the workspace. The queue is data/night-queue.json; the log is data/night.log.
//   node night.mjs add <file with the prompt> [--name "<game>"]   queue a build (a second one for the same game joins it)
//   node night.mjs list                                            what is waiting
//   node night.mjs remove <id>                                     take one out
//   node night.mjs run                                             build everything waiting (the nightly job runs this)
//   node night.mjs schedule [HH:MM]                                print the command that runs it every night (default 00:40)
// Each build is `claude -p "<prompt>"` in the workspace with permission prompts off and questions disabled, so
// it never stops to ask anything; the next one starts when it exits. What is left at 09:00 waits for the next night.
import { readFileSync, writeFileSync, appendFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';

const Q = 'data/night-queue.json', LOG = 'data/night.log';
const load = () => { try { return JSON.parse(readFileSync(Q, 'utf8')); } catch { return []; } };
const save = (q) => { mkdirSync('data', { recursive: true }); writeFileSync(Q, JSON.stringify(q, null, 1) + '\n'); };
const log = (m) => { const l = `${new Date().toISOString()} ${m}`; console.log(l); mkdirSync('data', { recursive: true }); appendFileSync(LOG, l + '\n'); };
const [cmd, arg] = process.argv.slice(2);
const flag = (k) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : undefined; };
const queued = (q) => q.filter((x) => x.status === 'queued');

if (cmd === 'add') {
  if (!arg || !existsSync(arg)) { console.error('usage: night.mjs add <file with the prompt> [--name "<game>"]'); process.exit(1); }
  const prompt = readFileSync(arg, 'utf8').trim(), name = flag('name') || '';
  const q = load();
  const same = name && queued(q).find((x) => x.name === name);
  if (same) { same.prompt += `\n\nAlso, added later:\n${prompt}`; save(q); console.log(`Added to tonight's builds: joined the build already waiting for "${name}" (${same.id}).`); }
  else { const id = randomUUID().slice(0, 8); q.push({ id, name, prompt, at: new Date().toISOString(), status: 'queued' }); save(q); console.log(`Added to tonight's builds: ${name || id}, number ${queued(q).length} in line.`); }
} else if (cmd === 'list') {
  const q = load();
  if (!q.length) console.log('Nothing queued.');
  for (const x of q) console.log(`${x.id}  ${x.status.padEnd(7)} ${x.name || x.prompt.slice(0, 60)}`);
} else if (cmd === 'remove') {
  const q = load(), n = q.length, left = q.filter((x) => !(x.id === arg && x.status === 'queued'));
  save(left); console.log(left.length < n ? `Took ${arg} out.` : `No waiting build ${arg}.`);
} else if (cmd === 'run') {
  const q0 = load(); q0.filter((x) => x.status === 'running').forEach((x) => { x.status = 'queued'; }); save(q0); // a crash puts it back in line
  for (;;) {
    const h = new Date().getHours();
    if (h >= 9 && h < 18) { log(`09:00: ${queued(load()).length} left for the next night`); break; }
    const it = queued(load())[0];
    if (!it) { log('queue empty'); break; }
    const set = (p) => { const q = load(); Object.assign(q.find((x) => x.id === it.id) || {}, p); save(q); };
    set({ status: 'running', startedAt: new Date().toISOString() });
    log(`building ${it.name || it.id}`);
    const code = await new Promise((done) => {
      const c = spawn('claude', ['-p', it.prompt, '--dangerously-skip-permissions', '--disallowedTools', 'AskUserQuestion'], { stdio: ['ignore', 'inherit', 'inherit'], shell: process.platform === 'win32' });
      c.on('exit', done); c.on('error', () => done(-1));
    });
    set({ status: code === 0 ? 'done' : 'failed', endedAt: new Date().toISOString(), exit: code });
    log(`${it.name || it.id}: ${code === 0 ? 'done' : 'failed (exit ' + code + ')'}`);
  }
} else if (cmd === 'schedule') {
  const at = /^\d{2}:\d{2}$/.test(arg || '') ? arg : '00:40', ws = resolve('.'), me = resolve(import.meta.filename);
  const [hh, mm] = at.split(':');
  console.log(process.platform === 'win32'
    ? `schtasks /Create /SC DAILY /ST ${at} /TN "Game Scout - Night builds" /TR "cmd /c cd /d \\"${ws}\\" && node \\"${me}\\" run" /F\n(In Task Scheduler, tick "Wake the computer to run this task" if it may be asleep.)`
    : `Add this line with \`crontab -e\` (the computer must be awake at ${at}):\n${Number(mm)} ${Number(hh)} * * * cd "${ws}" && node "${me}" run`);
} else {
  console.error('usage: night.mjs add <file> [--name …] | list | remove <id> | run | schedule [HH:MM]'); process.exit(1);
}
