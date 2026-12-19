// Save a new version of a shortlist idea without hand-editing data/ideas.json, data/roblox_ideas.json or data/mobile_ideas.json
// (the file that holds the id, or the parent's id for a variant, is the one changed).
// Write the new version's fields (any of idea, combo, group, pitch, concept, evidence, refs, scores) to a JSON file,
// then, from the workspace:  node "$S/ideas/iterate.mjs" <id> new-version.json
// Keeps the id, adds 1 to version, and pushes the previous version (without its own history) onto history.
// To add a variant instead (a new idea), give a new id in the file and pass --variant-of <parentId>:
//   node "$S/ideas/iterate.mjs" --variant-of <parentId> variant.json
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const args = process.argv.slice(2);
const vi = args.indexOf('--variant-of');
const file = args.filter((a, i) => !a.startsWith('--') && i !== vi + 1).at(-1);
const want = vi >= 0 ? args[vi + 1] : args.find((a) => !a.startsWith('--') && a !== file);
const path = ['data/ideas.json', 'data/roblox_ideas.json', 'data/mobile_ideas.json'].find((f) => existsSync(f) && JSON.parse(readFileSync(f, 'utf8')).ideas?.some((x) => x.id === want)) || 'data/ideas.json';
const doc = JSON.parse(readFileSync(path, 'utf8'));
const patch = JSON.parse(readFileSync(file, 'utf8'));

if (vi >= 0) {
  const parent = args[vi + 1];
  if (!doc.ideas.some((x) => x.id === parent)) throw new Error(`no idea "${parent}" in ${path}`);
  if (!patch.id || doc.ideas.some((x) => x.id === patch.id)) throw new Error('a variant needs a new, unused id');
  doc.ideas.push({ ...patch, version: 1, parent });
  console.log(`added variant ${patch.id} of ${parent}`);
} else {
  const id = args.find((a) => !a.startsWith('--') && a !== file);
  const i = doc.ideas.findIndex((x) => x.id === id);
  if (i < 0) throw new Error(`no idea "${id}" in ${path}`);
  const old = doc.ideas[i];
  const { history = [], ...prev } = old;
  doc.ideas[i] = { ...old, ...patch, id, version: (Number(old.version) || 1) + 1, history: [...history, prev] };
  console.log(`${id}: version ${prev.version || 1} → ${doc.ideas[i].version}`);
}
writeFileSync(path, JSON.stringify(doc, null, 2));
