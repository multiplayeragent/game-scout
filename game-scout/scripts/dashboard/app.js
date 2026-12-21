// Game Scout dashboard. Data arrives as window.GS_DATA = { dataset: [rows] } (all values strings, from out/*.csv)
// and window.GS_META = { built, dir }. Each [data-draw=name] element is drawn by the function registered for name.
(function () {
  const DATA = window.GS_DATA || {};
  const META = window.GS_META || {};
  const dash = {
    colors: ['#c4623d', '#3d7cc4', '#5a9a5a', '#a35bb0'],
    fns: {},
    data(n) { return DATA[n] ? { status: 'ok', data: DATA[n] } : { status: 'missing', data: [] }; },
    draw(n, fn) {
      if (fn) { this.fns[n] = fn; return; }
      const f = this.fns[n];
      if (!f) return;
      document.querySelectorAll(`[data-draw="${n}"]`).forEach((el) => { try { f(el); } catch (e) { console.error('draw', n, e); } });
    },
  };
  window.dash = dash;

  // hide sections whose data was not collected
  document.querySelectorAll('[data-need]').forEach((s) => {
    if (!s.dataset.need.split(' ').every((n) => DATA[n] && DATA[n].length)) s.hidden = true;
  });

  const num = (v) => (v == null || v === '' ? NaN : Number(v));
  const fmtInt = d3.format(',');
  const money = (v) => (v >= 1e9 ? '$' + d3.format('.2~f')(v / 1e9) + 'B' : v >= 1e6 ? '$' + d3.format('.3~f')(v / 1e6) + 'M' : v >= 1e3 ? '$' + d3.format('.3~f')(v / 1e3) + 'K' : '$' + d3.format(',.0f')(v));
  const short = (v) => (!Number.isFinite(v) ? '—' : v >= 1e9 ? d3.format('.2~f')(v / 1e9) + 'B' : v >= 1e6 ? d3.format('.3~f')(v / 1e6) + 'M' : v >= 1e4 ? d3.format('.3~f')(v / 1e3) + 'K' : fmtInt(v));
  const safeUrl = (u) => (/^https?:\/\//.test(u || '') ? u : null);
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const link = (url, text) => { const u = safeUrl(url); if (!u) return mk('span', '', text); const a = mk('a', '', text); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const pctTxt = (v) => { const n = num(v); return Number.isFinite(n) ? (n > 0 ? '+' : '') + n + '%' : '—'; };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('gs:' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('gs:' + k, JSON.stringify(v)); } catch {} } };
  const summary = (DATA.summary || [])[0] || {};

  // ---------- header facts
  dash.draw('meta', (el) => {
    const k = el.dataset.key;
    el.textContent = k === 'built' ? (META.built || '').slice(0, 10) : k === 'platforms' ? (DATA.platforms || []).map((p) => p.platform).join(', ') : k === 'websites' ? [...new Set((DATA.web || []).map((r) => r.site))].join(', ')
      : k === 'games' ? fmtInt(d3.sum(DATA.platforms || [], (p) => num(p.games))) : summary[k] != null ? (/pct/.test(k) ? d3.format('.1f')(num(summary[k])) + '%' : fmtInt(num(summary[k]))) : '—';
  });

  // ---------- the day's graphic (cross/daily.mjs → window.GS_DAILY): the facts drawn over its painted picture, which
  // sits next to the page (out/daily-art.png, or history/<run>/daily-art.png for a run's own page)
  (() => {
    const d = window.GS_DAILY, box = document.getElementById('daily');
    const dd = document.getElementById('dailyDate'); if (dd) dd.textContent = d?.date || (META.built || '').slice(0, 10);
    if (!box || !d?.panels?.length) return;
    const dl = document.getElementById('dailyDl');
    if (dl && d.card === 'daily.png') { dl.hidden = false; dl.href = 'daily.png'; dl.download = `game-scout-${d.run || 'today'}.png`; }
    if (d.art === 'daily-art.png') document.getElementById('dailyArt').style.backgroundImage = 'url("daily-art.png")';
    const lk = (cls, text, url) => { const u = safeUrl(url), e = mk(u ? 'a' : 'span', cls, text); if (u) { e.href = u; e.target = '_blank'; e.rel = 'noopener'; } return e; };
    document.getElementById('dailyPanels').replaceChildren(...d.panels.map((p) => {
      const c = mk('div', 'p'), n = lk('n', p.name, p.url); n.title = p.name;
      c.append(mk('div', 'pl', p.platform), n, mk('div', 'bg', p.big), mk('div', 'ln', [p.kind, p.line].filter(Boolean).join(' · ')));
      const pb = mk('button', 'pb', 'Build a prototype from it'); pb.type = 'button';
      pb.addEventListener('click', () => window.gsBuildFrom({ name: p.name, platform: p.platform, url: safeUrl(p.url) || '', blurb: '', detail: [p.big, p.kind, p.line].filter(Boolean) }));
      c.append(pb);
      return c;
    }));
    document.getElementById('dailyStats').replaceChildren(...(d.stats || []).map((x) => {
      const c = mk('div', 's'), v = x.url ? lk('sv', x.value, x.url) : mk(x.anchor ? 'a' : 'span', 'sv', x.value);
      if (!x.url && x.anchor) v.href = '#' + x.anchor;
      c.append(mk('div', 'sl', x.label), v, mk('div', 'sn', x.note)); return c;
    }));
    box.hidden = false;
  })();

  // ---------- generic filters (.flt with data-t/data-field/data-op) and click-to-sort headers
  const DRAWS = { hits: ['hitsTable', 'count'], rising: ['risingTable', 'rcount'], web: ['webTable', 'wcount'], rgames: ['rgames', 'gcount'], rstyles: ['rstyles'], adg: ['adGames'] };
  const SORTSEL = { sort: 'hits', gsort: 'rgames', wsort: 'web' };
  const sortBy = {};
  const redraw = (t) => (DRAWS[t] || []).forEach((n) => dash.draw(n));
  const days = (v) => { const t = Date.parse(v); return Number.isFinite(t) ? (Date.now() - t) / 864e5 : NaN; };
  const filter = (t, rows) => {
    const ctl = [...document.querySelectorAll(`.flt[data-t="${t}"]`)].filter((c) => c.value !== '');
    const q = (document.querySelector(`.q[data-t="${t}"]`)?.value || '').trim().toLowerCase();
    return rows.filter((r) => (!q || Object.values(r).join(' ').toLowerCase().includes(q)) && ctl.every((c) => {
      const v = c.value, x = r[c.dataset.field], op = c.dataset.op || 'eq', n = num(x);
      if (op === 'eq') return String(x) === v;
      if (op === 'min') return n >= Number(v);
      if (op === 'sign') return v === 'up' ? n > 0 : n < 0;
      if (op === 'range') { const [a, b] = v.split('_').map(Number); return n >= a && n <= b; }
      if (op === 'within') { const d = days(x), k = Number(v); return Number.isFinite(d) && (k > 0 ? d <= k : d > -k); }
      return true;
    }));
  };
  const sortH = (t, rows) => {
    const s = sortBy[t];
    if (!s) return rows;
    const val = (r) => { const x = r[s.field]; if (x === '' || x == null) return null; if (/^\d{4}-\d{2}/.test(x)) return x; const n = parseFloat(String(x).replace(/,/g, '')); return Number.isFinite(n) && /^[\d.,+-]/.test(String(x)) ? n : String(x).toLowerCase(); };
    return [...rows].sort((a, b) => { const x = val(a), y = val(b); if (x === null) return y === null ? 0 : 1; if (y === null) return -1; const c = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y)); return s.dir === 'asc' ? c : -c; });
  };
  const bySelect = (rows, field) => (field === 'released' || field === 'created' ? [...rows].sort((a, b) => String(b[field]).localeCompare(String(a[field]))) : [...rows].sort((a, b) => (num(b[field]) || -1) - (num(a[field]) || -1)));
  document.addEventListener('change', (e) => {
    const c = e.target;
    if (c.classList?.contains('flt')) redraw(c.dataset.t);
    const t = SORTSEL[c.id];
    if (t) { delete sortBy[t]; document.querySelectorAll(`table[data-t="${t}"] th`).forEach((h) => h.removeAttribute('aria-sort')); redraw(t); }
  });
  document.addEventListener('input', (e) => { if (e.target.classList?.contains('q')) redraw(e.target.dataset.t); });
  document.addEventListener('click', (e) => {
    const th = e.target.closest?.('table[data-t] th[data-field]');
    if (!th) return;
    const tb = th.closest('table'), t = tb.dataset.t, f = th.dataset.field, cur = sortBy[t];
    const dir = cur && cur.field === f ? (cur.dir === 'desc' ? 'asc' : 'desc') : (/^(name|style|site|genre|platform|team|tags|creator|group)$/.test(f) ? 'asc' : 'desc');
    sortBy[t] = { field: f, dir };
    tb.querySelectorAll('th').forEach((h) => h.removeAttribute('aria-sort'));
    th.setAttribute('aria-sort', dir === 'asc' ? 'ascending' : 'descending');
    redraw(t);
  });
  dash.draw('opts', (el) => {
    const d = DATA[el.dataset.source];
    if (!d || el.options.length) return;
    el.append(new Option(el.dataset.all || 'Any', ''));
    [...new Set(d.map((r) => r[el.dataset.field]).filter((v) => v !== '' && v != null))].sort((a, b) => String(a).localeCompare(String(b))).forEach((v) => el.append(new Option(v, v)));
  });
  document.querySelectorAll('details.sec').forEach((dt) => dt.addEventListener('toggle', () => {
    if (dt.open) new Set([...dt.querySelectorAll('[data-draw]')].map((e) => e.dataset.draw)).forEach((n) => dash.draw(n));
  }));
  const countText = (rows, cap) => `${fmtInt(rows.length)} games${rows.length > cap ? `, first ${cap} shown` : ''}`;
  const emptyRow = (el, cols, text) => { const tr = el.insertRow(); const td = tr.insertCell(); td.colSpan = cols; td.className = 'muted'; td.textContent = text; };

  // ---------- shortlist: full concepts, picks, notes and prompts to iterate with Claude
  const SC = [['demand', 'Demand'], ['gap', 'Gap'], ['buildable', 'Build in a day'], ['hook', 'Hook'], ['mp_twist', 'MP twist']];
  const openIdeas = new Set();
  async function copy(text, btn) {
    let ok = false;
    try { await navigator.clipboard.writeText(text); ok = true; } catch {
      const ta = mk('textarea'); ta.value = text; document.body.append(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch {} ta.remove();
    }
    if (!btn) return ok;
    const old = btn.textContent; btn.textContent = ok ? 'Copied: paste it into Claude' : 'Copy failed: select the text below'; setTimeout(() => { btn.textContent = old; }, 2500);
    if (!ok) { const pre = btn.closest('.idea')?.querySelector('pre.prompt'); if (pre) { pre.hidden = false; pre.textContent = text; } }
    return ok;
  }
  // a short message at the bottom of the screen
  function toast(text) {
    let t = document.getElementById('gstoast');
    if (!t) { t = mk('div', 'gstoast'); t.id = 'gstoast'; t.setAttribute('role', 'status'); document.body.append(t); }
    t.textContent = text; t.classList.add('show');
    clearTimeout(toast.timer); toast.timer = setTimeout(() => t.classList.remove('show'), 4000);
  }
  // the notes in a prototype's box went out with a copied prompt: empty the box and say so
  const sentIn = (key, what, redraw) => { store.set(key, ''); toast(`Sent in: ${what}. Paste the prompt into Claude.`); redraw(); };
  const conceptText = (r, c) => JSON.stringify({ id: r.id, version: Number(r.version) || 1, idea: r.idea, combo: r.combo, group: r.group, pitch: r.pitch, concept: c }, null, 2);
  const dirNote = META.dir ? ` The Game Scout workspace is the folder named "${META.dir}".` : '';
  // mobile shortlist ids start with mob-, streamer picks with strm-
  const kindOf = (r) => (r.id.startsWith('strm-') ? 'streamer pick' : r.id.startsWith('mob-') ? 'mobile shortlist idea' : 'shortlist idea');
  const phoneNote = (r) => (r.id.startsWith('mob-') ? '\n\nBuild it for a phone: portrait, one thumb, touch controls, sessions of a few minutes, and a first screen that plays without a tutorial. It is a browser game now; keep it easy to wrap for the App Store and Google Play later.' : '');
  const PROMPTS = {
    iterate: (r, c, notes) => `Use the game-scout skill to iterate on ${kindOf(r)} "${r.id}" (version ${r.version || 1}).${dirNote}\n\nMy notes:\n${notes || '(none: tighten it and make the hook stronger)'}\n\nRewrite the concept with these notes as a new version (same id, version + 1, the old version kept in its history), re-score it against the data, then rebuild the dashboard.\n\nCurrent concept:\n${conceptText(r, c)}`,
    variants: (r, c, notes) => `Use the game-scout skill to make 3 variants of ${kindOf(r)} "${r.id}".${dirNote} Each variant keeps what the data says works and changes one big thing (who plays and how many, the theme, or the core action). Score each against the data, add them to the shortlist as new ideas with parent "${r.id}", then rebuild the dashboard.\n\nMy notes:\n${notes || '(none)'}\n\nCurrent concept:\n${conceptText(r, c)}`,
    prototype: (r, c, notes) => `Build a playable prototype of this game concept as a single HTML file I can open in a browser. Build only "first build" for now, so I can test the hook today.${phoneNote(r)} It's designed to be played with friends, so make it multiplayer with Multiplayer Agent (multiplayeragent.com, the make-it-multiplayer skill). Keep it local for now: no publishing until I ask for a public link.\n\nMy notes:\n${notes || '(none)'}\n\nConcept:\n${conceptText(r, c)}`,
    way: (r, c, notes, o, n, pr) => pr
      ? `Use the game-scout skill to do the next round of the prototype for way ${n} ("${o.name}") of ${kindOf(r)} "${r.id}".${dirNote} The prototype is in the folder "${pr.dir}" (round ${pr.round || 1} so far). Read its PROTOTYPE.md, add these notes to it as round ${(Number(pr.round) || 1) + 1}, make the changes, and record the new state. Keep it local unless my notes ask for a public link.\n\nMy notes:\n${notes || '(none: fix what is weakest and make the hook land faster)'}`
      : `Use the game-scout skill to prototype way ${n} ("${o.name}") of ${kindOf(r)} "${r.id}".${dirNote}\n\nThe way to build it: ${o.name}: ${o.how}\nWhy: ${o.why}${phoneNote(r)}\n\nMy notes:\n${notes || '(none)'}\n\nConcept:\n${conceptText(r, c)}`,
    publish: (r, notes, o, n, pr) => `Use the game-scout skill to give the prototype for way ${n} ("${o.name}") of ${kindOf(r)} "${r.id}" a public link.${dirNote} The prototype is in the folder "${pr.dir}". Follow the skill's public-link steps: connect my Multiplayer Agent account, bring the analytics up to the full list, publish it, check the events and logs, and record the link.${notes ? `\n\nDo these changes first:\n${notes}` : ''}`,
  };
  const PROTOS = window.GS_PROTOS || {};
  // ---- "Build a prototype from it": any game on the page (hover card, headline panel) becomes a prototype,
  // recorded as game-<slug> way 1 and listed under "Prototypes from games"
  const gameId = (name) => 'game-' + (String(name).toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 59) || 'game');
  const PLATFORM_OF = [[/apps\.apple\.com/, 'App Store'], [/play\.google\.com/, 'Google Play'], [/steampowered/, 'Steam'], [/roblox\.com/, 'Roblox'], [/crazygames/, 'CrazyGames'], [/poki\.com/, 'Poki'], [/y8\.com/, 'Y8'], [/itch\.io/, 'itch.io'], [/playgama/, 'Playgama']];
  const cardGame = (g, a) => {
    const url = safeUrl(g.url) || safeUrl(a?.href) || '';
    const platform = (PLATFORM_OF.find(([re]) => re.test(url)) || [])[1] || g.platform || '';
    const name = String(a?.classList.contains('gm') ? g.name : (a?.textContent || '').replace(/\s*↗$/, '').trim() || g.name).split(/\s[-–—|]\s/)[0].trim();
    return { name, platform, url, blurb: g.blurb || '', detail: g.detail || [] };
  };
  const gameText = (g) => [`Game: ${g.name}`, g.platform && `Platform: ${g.platform}`, g.url && `Page: ${g.url}`, g.detail?.length && `Its numbers on the dashboard: ${g.detail.join(' · ')}`, g.blurb && `What its page says: ${g.blurb}`].filter(Boolean).join('\n');
  const gamePhone = (g) => (/app store|google play|ios|android|mobile/i.test(g.platform || '') ? ' It is a phone game: build for portrait, one thumb, touch controls and sessions of a few minutes.' : '');
  PROMPTS.game = (g, notes) => `Use the game-scout skill to prototype a game like ${g.name} (id "${gameId(g.name)}").${dirNote} Find out why it works (its page, gameplay videos, reviews), then build an original one-day multiplayer game on its core loop: its own name, theme, characters and art, never ${g.name}'s.${gamePhone(g)}\n\n${gameText(g)}\n\nMy notes:\n${notes || '(none)'}`;
  PROMPTS.gameRound = (id, pr, notes) => `Use the game-scout skill to do the next round of the prototype for way 1 ("Like ${pr.game?.name || id}") of game "${id}".${dirNote} The prototype is in the folder "${pr.dir}" (round ${pr.round || 1} so far). Read its PROTOTYPE.md, add these notes to it as round ${(Number(pr.round) || 1) + 1}, make the changes, and record the new state. Keep it local unless my notes ask for a public link.\n\nMy notes:\n${notes || '(none: fix what is weakest and make the hook land faster)'}`;
  PROMPTS.gamePublish = (id, pr, notes) => `Use the game-scout skill to give the prototype for way 1 ("Like ${pr.game?.name || id}") of game "${id}" a public link.${dirNote} The prototype is in the folder "${pr.dir}". Follow the skill's public-link steps: connect my Multiplayer Agent account, bring the analytics up to the full list, publish it, check the events and logs, and record the link.${notes ? `\n\nDo these changes first:\n${notes}` : ''}`;
  let gbDlg = null;
  window.gsBuildFrom = (g) => {
    if (!g?.name) return;
    const id = gameId(g.name);
    if (PROTOS[id]?.[1]) { const sec = document.getElementById('gameprotos'); if (sec) { sec.querySelector('details').open = true; document.getElementById('gp-' + id)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); } toast(`${g.name} already has a prototype: it's in "Prototypes from games"`); return; }
    if (!gbDlg) { gbDlg = mk('dialog', 'gbdlg'); document.body.append(gbDlg); }
    gbDlg.replaceChildren();
    const ta = mk('textarea'); ta.rows = 3; ta.placeholder = 'Your twist or notes (optional): what to keep, what to change, players, device';
    const go = mk('button', 'btn pgo', 'Copy prompt'); go.type = 'button';
    const nb = mk('button', 'btn xs', "Copy for tonight's builds"); nb.type = 'button';
    const no = mk('button', 'btn xs', 'Cancel'); no.type = 'button'; no.addEventListener('click', () => gbDlg.close());
    go.addEventListener('click', async () => { if (await copy(PROMPTS.game(g, ta.value.trim()), go)) { gbDlg.close(); toast('Copied: paste it into Claude to build it'); } });
    nb.addEventListener('click', async () => { if (await copy(PROMPTS.night(`Like ${g.name}`, PROMPTS.game(g, ta.value.trim())), nb)) { gbDlg.close(); toast("Copied: paste it into Claude to add it to tonight's builds"); } });
    const bar = mk('div', 'gbbar'); bar.append(go, nb, no);
    gbDlg.append(mk('h3', '', `Build a prototype from ${g.name}`), mk('p', 'muted', `Copies a prompt for Claude: it studies ${g.name}${g.platform ? ` (${g.platform})` : ''}, then builds an original one-day multiplayer game on its core loop, on your computer. Its own name and art, not a copy.`), ta, bar);
    gbDlg.showModal(); ta.focus();
  };
  const PSTATE = { building: 'Building', playable: 'Playable', blocked: 'Blocked' };
  const VERDICTS = [
    ['tested', 'Undecided', "You've tried it and haven't decided yet."],
    ['advance', 'Advance', "It's worth more work: write or say what to change, then press Next round, or get a public link."],
    ['kill', 'Kill', 'Drop it.'],
  ];
  // talk instead of type: the browser's speech recognition (Chrome, Edge) writes into the box
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  function micButton(ta, onText) {
    const b = mk('button', 'btn xs mic', '🎤 Talk'); b.type = 'button';
    if (!Speech) { b.disabled = true; b.title = 'This browser has no speech recognition: use Chrome or Edge'; return b; }
    b.title = 'Talk about the changes; what you say is added to the box. Press again to stop.';
    let rec = null;
    b.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new Speech(); rec.lang = 'en-US'; rec.continuous = true; rec.interimResults = true;
      const base = ta.value ? ta.value.replace(/\s*$/, '') + ' ' : '';
      let done = '';
      rec.onresult = (e) => { let interim = ''; for (let k = e.resultIndex; k < e.results.length; k++) { const t = e.results[k][0].transcript; if (e.results[k].isFinal) done += t.trim() + ' '; else interim += t; } ta.value = base + done + interim; onText(ta.value); };
      rec.onerror = (e) => { b.title = 'Speech stopped: ' + e.error; };
      rec.onend = () => { rec = null; b.classList.remove('on'); b.textContent = '🎤 Talk'; ta.value = (base + done).trimEnd(); onText(ta.value); };
      rec.start(); b.classList.add('on'); b.textContent = '■ Stop'; ta.focus();
    });
    return b;
  }
  // ---- games named in an idea's text become links with a hover card (games_json, from shared/mentions.mjs)
  // pictures: https links, or files the collectors saved under out/img/ (a run's own page is in history/<run>/)
  const localImg = (u) => (/^img\/[\w/.-]+\.(jpe?g|png|webp|gif)$/i.test(u || '') && !u.includes('..') ? (META.where === 'history' ? '../../out/' : '') + u : '');
  const imgSrc = (u) => localImg(u) || (/^https:\/\/[^\s"'<>]+$/.test(u || '') ? u : '');
  // ad lookups saved by ads/lookup.mjs (window.GS_ADS), found by the game's short name
  const ADLOOKUPS = window.GS_ADS || [];
  const GAME_PAGE = /apps\.apple\.com|play\.google\.com|store\.steampowered\.com|roblox\.com\/games|crazygames|poki\.com|y8\.com|playgama|playdrop/;
  const adShort = (n) => String(n || '').replace(/\s*↗$/, '').split(/\s[-–—:|]\s|[:|]/)[0].replace(/[™®©]/g, '').trim();
  const adNorm = (n) => adShort(n).toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const savedAds = (n) => { const k = adNorm(n); return k ? ADLOOKUPS.find((r) => adNorm(r.q) === k || adNorm(r.name) === k) : null; };
  const gamesOf = (r) => { if (!r._games) { try { r._games = JSON.parse(r.games_json || '[]'); } catch { r._games = []; } } return r._games; };
  let gcard = null, gcardTimer = 0;
  function showCard(a, g) {
    clearTimeout(gcardTimer);
    if (!gcard) { gcard = mk('div', 'gcard'); gcard.addEventListener('mouseenter', () => clearTimeout(gcardTimer)); gcard.addEventListener('mouseleave', hideCard); document.body.append(gcard); }
    gcard.replaceChildren();
    const src = g.src || imgSrc(g.img);
    if (src) { const im = mk('img'); im.src = src; im.alt = ''; im.addEventListener('error', () => im.remove()); gcard.append(im); }
    const t = mk('div', 'gt'); t.append(mk('b', '', g.name), mk('span', 'gp', g.platform || '')); gcard.append(t);
    if (g.detail?.length) gcard.append(mk('div', 'gd', g.detail.join(' · ')));
    if (g.blurb) gcard.append(mk('div', 'gb', g.blurb.length > 220 ? g.blurb.slice(0, 220) + '…' : g.blurb));
    gcard.append(mk('div', 'gl', 'Click to open its page ↗'));
    // a game's store or site page: its ads (a saved lookup, or a prompt that looks them up)
    if (GAME_PAGE.test(g.url || a.href || '')) {
      const nm = adShort(g.adName || g.name), bt = mk('button', 'btn xs gads-btn', savedAds(nm) ? 'Show its ads' : 'Look up its ads'); bt.type = 'button';
      bt.title = savedAds(nm) ? 'Shows the saved ad lookup in the Ads section' : 'Copies a prompt that looks up its ads on Meta, Google and TikTok';
      bt.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); gcard.style.display = 'none'; window.gsAdsLookup(nm, g.dev || ''); });
      gcard.append(bt);
    }
    // any game: a prompt that builds an original prototype on its core loop
    if (GAME_PAGE.test(g.url || a.href || '') || a.classList.contains('gm')) {
      const bt = mk('button', 'btn xs gads-btn', 'Build a prototype from it'); bt.type = 'button';
      bt.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); gcard.style.display = 'none'; window.gsBuildFrom(cardGame(g, a)); });
      gcard.append(bt);
    }
    const b = a.getBoundingClientRect();
    gcard.style.display = 'block';
    const w = gcard.offsetWidth, h = gcard.offsetHeight;
    gcard.style.left = Math.max(8, Math.min(b.left, innerWidth - w - 8)) + scrollX + 'px';
    gcard.style.top = (b.bottom + h + 8 > innerHeight ? b.top - h - 6 : b.bottom + 6) + scrollY + 'px';
  }
  function hideCard() { gcardTimer = setTimeout(() => { if (gcard) gcard.style.display = 'none'; }, 150); }
  function linked(tag, cls, text, r) {
    const el = mk(tag, cls);
    const src = String(text || ''), norm = src.replace(/[’‘]/g, "'");
    const games = gamesOf(r).filter((g) => g.match && norm.includes(g.match)).sort((a, b) => b.match.length - a.match.length);
    const spans = [];
    for (const g of games) { let at = 0; while ((at = norm.indexOf(g.match, at)) >= 0) { const end = at + g.match.length; if (!spans.some(([x, y]) => at < y && end > x)) spans.push([at, end, g]); at = end; } }
    spans.sort((a, b) => a[0] - b[0]);
    let pos = 0;
    for (const [a0, b0, g] of spans) {
      if (a0 > pos) el.append(src.slice(pos, a0));
      const u = safeUrl(g.url), a = mk(u ? 'a' : 'span', 'gm', src.slice(a0, b0));
      if (u) { a.href = u; a.target = '_blank'; a.rel = 'noopener'; a.addEventListener('click', (e) => e.stopPropagation()); }
      a.addEventListener('mouseenter', () => showCard(a, g)); a.addEventListener('mouseleave', hideCard);
      a.addEventListener('focus', () => showCard(a, g)); a.addEventListener('blur', hideCard);
      el.append(a); pos = b0;
    }
    if (pos < src.length) el.append(src.slice(pos));
    return el;
  }
  // ---- since the compared run: did the numbers an idea rests on move? A rebuild updates numbers, not ideas.
  // Moved = a Steam tag pair's rate vs average changed by 0.75x or a quarter, or its kind of game's share on a
  // platform by 5 points (or a quarter, where it is 5%+).
  function sinceCheck(r) {
    const prev = window.gsPrev;
    if (!prev?.tables?.genres) return null;
    const key = (x) => String(x).split(' + ').map((y) => y.trim()).sort().join(' + ');
    const parts = String(r.combo || '').split(' + ').map((x) => x.trim()).filter(Boolean);
    const pairs = new Set(); parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => pairs.add(key(a + ' + ' + b))));
    const moves = [];
    for (const pr of pairs) {
      const a = (prev.tables.combos || []).find((x) => key(x.combo) === pr), b = (DATA.combos || []).find((x) => key(x.combo) === pr);
      if (!a || !b) continue;
      const x = Number(a.vs_average), y = Number(b.vs_average);
      moves.push({ big: Math.abs(y - x) >= 0.75 || (x > 0 && Math.abs(y - x) / x >= 0.25), steam: 1, size: Math.abs(y - x) / 4, text: `Steam ${pr}: ${x.toFixed(1)}× → ${y.toFixed(1)}× the average breakout rate` });
    }
    for (const b of (DATA.genres || []).filter((x) => x.group === r.group)) {
      const a = prev.tables.genres.find((x) => x.group === r.group && x.platform === b.platform);
      if (!a) continue;
      const x = Number(a.share_pct), y = Number(b.share_pct);
      if (!Number.isFinite(x) || !Number.isFinite(y)) continue;
      moves.push({ big: Math.abs(y - x) >= 5 || (x >= 5 && Math.abs(y - x) / x >= 0.25), steam: 0, size: Math.abs(y - x) / 3, text: `${b.platform}: ${x}% → ${y}% of players` });
    }
    if (!moves.length) return null;
    moves.sort((a, b) => b.steam - a.steam || b.size - a.size);
    const moved = moves.filter((m) => m.big);
    return { moved: moved.length > 0, label: prev.label, top: (moved.length ? moved : moves).slice(0, 3).map((m) => m.text), n: moves.length };
  }
  const confClass = (v) => (v >= 45 ? 'hi' : v >= 30 ? 'mid' : 'lo');
  const list = (items) => { const ul = mk('ul'); (items || []).forEach((t) => ul.append(mk('li', '', t))); return ul; };
  const block = (label, body) => { const d = mk('div', 'blk'); d.append(mk('div', 'lab', label)); d.append(typeof body === 'string' ? mk('p', '', body) : body); return d; };

  const redrawIdeas = () => { dash.draw('ideas'); dash.draw('roblox_ideas'); dash.draw('mobile_ideas'); dash.draw('streamer_ideas'); };
  // ---- would streamers play it? (shared/streamer.mjs): a 0–100 score from 5 parts, with the reasons
  const STRM_PARTS = [['watch', 'Fun to watch'], ['moments', 'Clip moments'], ['chat', 'Chat can play'], ['fresh', 'New every stream'], ['demand', 'Streaming demand']];
  const strmCls = (s) => (s >= 80 ? 'hi' : s >= 65 ? 'good' : s >= 50 ? 'mid' : 'lo');
  const strmParts = (r) => { try { return JSON.parse(r.streamer_parts || '{}'); } catch { return {}; } };
  const streamChip = (r) => {
    if (r.streamer === '' || r.streamer == null || !Number.isFinite(Number(r.streamer))) return null;
    const s = Number(r.streamer), p = strmParts(r), c = mk('span', 'strm ' + strmCls(s), `Streamers ${s}`);
    c.title = `Would streamers play it: ${s}/100, ${r.streamer_rating}. ${STRM_PARTS.map(([k, l]) => `${l} ${p[k] ?? '–'}/10`).join(' · ')}. ${r.streamer_why || ''}`;
    return c;
  };
  const streamBlock = (r) => {
    if (r.streamer === '' || r.streamer == null) return null;
    const p = strmParts(r), bars = mk('div', 'strmbars');
    for (const [k, l] of STRM_PARTS) { const v = Number(p[k]) || 0, row = mk('div', 'sb'), bar = mk('div', 'sbar'), fill = mk('div', 'fill ' + strmCls(v * 10)); fill.style.width = v * 10 + '%'; bar.append(fill); row.append(mk('span', 'l', l), bar, mk('b', '', v + '/10')); bars.append(row); }
    const g0 = mk('div'); g0.append(bars, linked('p', 'ev', r.streamer_why || '', r));
    return block(`Would streamers play it: ${r.streamer}/100, ${r.streamer_rating}`, g0);
  };
  const drawIdeas = (srcName) => (el) => {
    const d = DATA[srcName] || [];
    el.replaceChildren();
    if (!d.length) { el.append(mk('p', 'muted', srcName === 'roblox_ideas' ? 'No Roblox shortlist in this run.' : srcName === 'mobile_ideas' ? 'No mobile shortlist in this run.' : srcName === 'streamer_ideas' ? 'No streamer picks in this run. Ask Claude for games streamers would play.' : 'No shortlist yet. Ask Claude to write one from this data.')); return; }
    const strmPage = srcName === 'streamer_ideas';
    if (strmPage) {
      let tr = null; try { tr = JSON.parse(d[0].trends_json || 'null'); } catch {}
      if (tr?.summary) {
        const tb = mk('details', 'strmtrend'); tb.append(mk('summary', '', `What streamers play now${tr.at ? ` (read ${tr.at.slice(0, 10)})` : ''}`));
        // this week's streaming picture: the summary as one point per sentence, a table with headings, sources in columns
        const inner = mk('div', 'strmpanel');
        const pts = String(tr.summary).split(/(?<=[.!?])\s+(?=[A-Z"'(])/).map((x) => x.trim()).filter(Boolean);
        const ul = mk('ul', 'strmpts'); pts.forEach((x) => ul.append(mk('li', '', x)));
        inner.append(mk('div', 'strmh', 'The picture this week'), ul);
        if (tr.top?.length) {
          const t = mk('table', 'strmtop'), th = mk('thead'), hr = mk('tr'), body = mk('tbody');
          ['Game or category', 'Numbers', 'Trend', 'Why it matters'].forEach((h) => hr.append(mk('th', '', h)));
          th.append(hr);
          for (const x of tr.top) {
            const row = mk('tr'), tc = mk('td'), pill = mk('span', 'tpill ' + (x.trend || 'flat'), x.trend === 'up' ? '▲ Up' : x.trend === 'down' ? '▼ Down' : '– Flat');
            tc.append(pill);
            row.append(mk('td', 'nm', x.name), mk('td', 'num', x.viewers || ''), tc, mk('td', 'note', x.note || ''));
            body.append(row);
          }
          t.append(th, body);
          const wrap = mk('div', 'strmtablewrap'); wrap.append(t);
          inner.append(mk('div', 'strmh', 'What is streamed, and where it is heading'), wrap);
        }
        if (tr.sources?.length) {
          const sl = mk('ul', 'strmsrc'); tr.sources.forEach((x) => { const li = mk('li'); li.append(link(x.url, x.name || x.url)); sl.append(li); });
          inner.append(mk('div', 'strmh', `Sources (${tr.sources.length})`), sl);
        }
        tb.append(inner); el.append(tb);
      }
    }
    const picks = store.get('picks', {});
    for (const r of d) {
      let refs = [], c = {};
      try { refs = JSON.parse(r.refs_json || '[]'); } catch {}
      try { c = JSON.parse(r.concept_json || '{}'); } catch {}
      const det = mk('details', 'idea' + (picks[r.id] ? ' picked' : ''));
      det.open = openIdeas.has(r.id);
      det.addEventListener('toggle', () => { if (det.open) openIdeas.add(r.id); else openIdeas.delete(r.id); });
      const sum = mk('summary');
      sum.append(mk('div', 'rank', r.rank));
      const img = refs.map((x) => (x.imgs || []).map(imgSrc).find(Boolean)).find(Boolean);
      if (img) { const im = mk('img', 'thumb'); im.src = img; im.alt = ''; im.loading = 'lazy'; sum.append(im); } else sum.append(mk('div', 'thumb'));
      const mid = mk('div');
      const title = mk('div', 'name', r.idea);
      if (Number(r.version) > 1) title.append(mk('span', 'chip', 'v' + r.version));
      if (r.parent && Number(r.version) <= 1) title.append(mk('span', 'chip', 'variant of ' + r.parent));
      const sch = !strmPage && streamChip(r); if (sch) title.append(' ', sch);
      const since = sinceCheck(r);
      if (since) { const s0 = mk('span', 'chip since ' + (since.moved ? 'moved' : 'holds'), since.moved ? 'numbers moved' : 'holds'); s0.title = (since.moved ? 'Its numbers moved since the compared run' : 'Its numbers barely moved since the compared run') + ` (${since.label}): ` + since.top.join(' · '); title.append(s0); }
      mid.append(title, mk('div', 'combo', [r.combo, r.group, c.players].filter(Boolean).join(' · ')), mk('div', 'one', c.logline || r.pitch));
      const tot = mk('div', 'total'); tot.append(mk('span', '', r.total), mk('small', '', ' /25')); tot.title = "Claude's score for demand, gap, build in a day, hook and multiplayer (1–5 each), out of 25";
      const btn = mk('button', 'btn' + (picks[r.id] ? ' on' : ''), picks[r.id] ? 'Picked' : 'Pick'); btn.type = 'button'; btn.title = 'Marks the idea; picks and notes stay in this browser';
      btn.addEventListener('click', (ev) => { ev.preventDefault(); ev.stopPropagation(); const p = store.get('picks', {}); p[r.id] = !p[r.id]; store.set('picks', p); redrawIdeas(); });
      const right = mk('div', 'right');
      if (strmPage) { const big = mk('div', 'strmscore ' + strmCls(Number(r.streamer))); big.append(mk('b', '', r.streamer), mk('small', '', '/100'), mk('div', 'rt', r.streamer_rating)); big.title = 'Would streamers play it: ' + (r.streamer_why || ''); right.append(big, btn); }
      else right.append(tot, btn);
      const cv = num(r.confidence);
      const conf = mk('div', 'conf ' + (Number.isFinite(cv) ? confClass(cv) : ''));
      if (Number.isFinite(cv)) { conf.append(mk('b', '', cv + '%'), mk('small', '', 'confidence')); conf.title = `Claude's confidence that a one-day prototype is worth more work. ${r.confidence_why || ''}`.trim(); }
      let opts = [];
      try { opts = JSON.parse(r.options_json || '[]'); } catch {}
      const ways = PROTOS[r.id] || {};
      const nProto = Object.keys(ways).length;
      if (nProto) {
        const best = ['playable', 'building', 'blocked'].find((s) => Object.values(ways).some((p) => p.status === s)) || 'building';
        const pb = mk('span', 'chip pst ' + best, `${nProto} prototype${nProto > 1 ? 's' : ''} · ${PSTATE[best]}`);
        pb.title = 'Prototyping: ' + Object.entries(ways).map(([w, p]) => `way ${w} ${(PSTATE[p.status] || 'Building').toLowerCase()}`).join(' · ');
        title.append(pb);
      }
      sum.append(mid, right, conf, mk('div', 'chev', '›'));

      const body = mk('div', 'body');
      const grid = mk('div', 'cgrid');
      grid.append(block('The pitch', linked('p', '', r.pitch, r)));
      if (c.core_loop?.length) { const ol = mk('ol'); c.core_loop.forEach((t) => ol.append(mk('li', '', t))); grid.append(block('Core loop', ol)); }
      if (c.multiplayer) grid.append(block('Multiplayer', linked('p', '', c.multiplayer, r)));
      if (c.progression) grid.append(block('Progression', c.progression));
      const facts = [['Players', c.players], ['Session', c.session], ['Controls', c.controls], ['Look', c.art]].filter(([, v]) => v);
      if (facts.length) { const dl = mk('dl'); facts.forEach(([k, v]) => dl.append(mk('dt', '', k), mk('dd', '', v))); grid.append(block('At a glance', dl)); }
      if (c.shorts_hook) grid.append(block('The 3-second hook for a short', linked('p', '', c.shorts_hook, r)));
      if (c.first_build?.length) grid.append(block('First build (one day)', list(c.first_build)));
      if (c.later?.length) grid.append(block('Later', list(c.later)));
      if (c.risks?.length) grid.append(block('Risks', list(c.risks)));
      body.append(grid);
      const sbx = streamBlock(r);
      if (strmPage) { if (sbx) body.append(sbx); }
      else { const sc = mk('div', 'scores'); for (const [k, lab] of SC) { const s = mk('div', 'sc'); s.append(mk('b', '', r[k]), lab); sc.append(s); } body.append(sc); }
      if (Number.isFinite(cv)) body.append(block(`Confidence ${cv}%: chance a one-day prototype is worth taking further (judgment, not data)`, linked('p', 'ev', r.confidence_why || '', r)));
      body.append(block(strmPage ? 'Streaming numbers behind it' : 'Why the data likes it', linked('p', 'ev', r.evidence, r)));
      if (!strmPage && sbx) body.append(sbx);
      if (strmPage) { let sg = []; try { sg = JSON.parse(r.streamed_json || '[]'); } catch {} if (sg.length) { const ul = mk('ul'); sg.forEach((x) => { const li = mk('li'); li.append(link(x.url, x.name + ' ↗'), mk('span', 'muted', ` · ${x.platform}${x.note ? ': ' + x.note : ''}`)); ul.append(li); }); body.append(block('Streamed games it learns from', ul)); } }
      if (since) body.append(block(since.moved ? `Numbers moved since ${since.label}: worth a second look` : `Holds since ${since.label}: none of its ${since.n} numbers moved much, so the idea and its scores stay (its evidence above still quotes the numbers from when it was written)`, mk('p', 'ev', (since.moved ? 'Biggest moves: ' : 'Biggest changes: ') + since.top.join(' · ') + '.')));
      if (r.elsewhere) body.append(block(`${r.group} on the other platforms`, mk('p', 'ev', r.elsewhere)));
      if (refs.length) {
        const lr = mk('div', 'linkrow'); refs.forEach((x) => lr.append(link(x.url, `${x.name} ↗`)));
        const rs = mk('div', 'refs');
        for (const x of refs) {
          const shots = (x.imgs || []).map(imgSrc).filter(Boolean);
          if (!shots.length) continue;
          const box = mk('div', 'ref'); const t = mk('div', 'rt'); t.append(link(x.url, x.name)); if (x.note) t.append(mk('span', '', ` · ${x.note}`)); else if (x.reviews) t.append(mk('span', '', ` · ${fmtInt(num(x.reviews))} reviews`));
          const strip = mk('div', 'shots');
          shots.forEach((u) => { const a = mk('a'); const su = safeUrl(x.url); if (su) { a.href = su; a.target = '_blank'; a.rel = 'noopener'; } const im = mk('img'); im.src = u; im.alt = x.name; im.loading = 'lazy'; a.append(im); strip.append(a); });
          box.append(t, strip); rs.append(box);
        }
        const g = mk('div'); g.append(lr, rs); body.append(block('Games to look at', g));
      }
      // iterate
      const it = mk('div', 'iterate');
      it.append(mk('div', 'lab', 'Your notes on this idea (they go with whichever button you press)'));
      const ta = mk('textarea'); ta.rows = 3; ta.placeholder = 'e.g. make it 2-player on one phone, darker theme, shorter rounds'; ta.value = store.get('notes:' + r.id, '');
      ta.addEventListener('input', () => store.set('notes:' + r.id, ta.value));
      const bar = mk('div', 'bar2');
      if (opts.length) {
        const wl = mk('div', 'ways');
        opts.forEach((o, i) => {
          const n = i + 1, pr = ways[n];
          const row = mk('div', 'way');
          const txt = mk('div', 'wtxt'); const nm = mk('b', '', `${n}. ${o.name}`); txt.append(nm, linked('span', '', `: ${o.how}`, r));
          if (o.why) txt.append(linked('div', 'ev', o.why, r));
          const fbKey = `fb:${r.id}:${n}`;
          if (pr) {
            const line = mk('div', 'pline');
            line.append(mk('span', 'chip pst ' + (pr.status || 'building'), PSTATE[pr.status] || 'Building'));
            // played from its folder next to the workspace (this page is out/ or history/<run>/)
            if (pr.dir && !/^([a-z]:|\/)/i.test(pr.dir)) { const lp = mk('a', '', 'Play it ↗'); lp.href = (META.where === 'history' ? '../../' : '../') + pr.dir.replace(/\/?$/, '/') + 'index.html'; lp.target = '_blank'; lp.title = 'Opens its index.html on this computer; two windows make two players'; line.append(lp); }
            if (safeUrl(pr.link)) line.append(link(pr.link, 'Public link ↗'));
            else {
              const pb = mk('button', 'btn xs', 'Get public link'); pb.type = 'button';
              pb.title = 'Copies a prompt that publishes it, with analytics checked, and records the link (uses the feedback box, if any)';
              pb.addEventListener('click', async () => { if (await copy(PROMPTS.publish(r, store.get(fbKey, '').trim(), o, n, pr), pb)) sentIn(fbKey, `public link for ${o.name}`, redrawIdeas); });
              line.append(pb);
            }
            const vk = `verdict:${r.id}:${n}`, cur = store.get(vk, '');
            line.append(mk('span', 'muted', 'Verdict:'));
            for (const [v, lab, tip] of VERDICTS) {
              const vb = mk('button', 'btn xs' + (cur === v ? ' on' : ''), lab); vb.type = 'button'; vb.title = tip;
              vb.addEventListener('click', () => { store.set(vk, cur === v ? '' : v); redrawIdeas(); });
              line.append(vb);
            }
            txt.append(line, mk('div', 'pdir muted', [pr.note, `round ${pr.round || 1}`, pr.dir].filter(Boolean).join(' · ')));
            if (cur !== 'kill') {
              // what to change next: typed or said; Next round (or Get public link) sends it; shown for every prototype not killed
              const fb = mk('div', 'fbbox');
              const fta = mk('textarea'); fta.rows = 3; fta.value = store.get(fbKey, '');
              fta.placeholder = 'What should change in the next round? Type it or press Talk, then press Next round.';
              fta.addEventListener('input', () => store.set(fbKey, fta.value));
              const fbar = mk('div', 'fbbar'); fbar.append(micButton(fta, (v) => store.set(fbKey, v)), mk('span', 'muted', 'Next round, on the right, copies a prompt with this.'));
              fb.append(fta, fbar); txt.append(fb);
            }
          }
          const oc = num(o.confidence);
          const pct = mk('div', 'oconf ' + (Number.isFinite(oc) ? confClass(oc) : ''), Number.isFinite(oc) ? oc + '%' : '');
          if (Number.isFinite(oc)) pct.title = `Confidence that this way is worth taking further: ${oc}%`;
          const go = mk('button', 'btn pgo', pr ? 'Next round' : 'Prototype'); go.type = 'button'; go.title = pr ? 'Copies a prompt that sends your notes to the same game' : 'Copies a prompt that builds this way as a game on your computer';
          go.addEventListener('click', () => {
            // a next round with nothing to change only replays the old brief: ask for the changes first
            if (pr && store.get(`verdict:${r.id}:${n}`, '') !== 'kill' && !store.get(fbKey, '').trim()) { go.textContent = 'Type what to change first'; setTimeout(() => { go.textContent = 'Next round'; }, 2500); row.querySelector('textarea')?.focus(); return; }
            copy(PROMPTS.way(r, c, (pr && store.get(fbKey, '').trim()) || ta.value.trim(), o, n, pr), go).then((ok) => { if (ok && pr) sentIn(fbKey, `next round of ${o.name}`, redrawIdeas); });
          });
          // Add to tonight's builds: copies a prompt that queues this same round for the nightly run (night.mjs)
          if (pr) {
            const nb = mk('button', 'btn xs', "Add to tonight's builds"); nb.type = 'button'; nb.title = 'Copies a prompt that queues this next round to be built tonight';
            nb.addEventListener('click', () => {
              const notes = store.get(fbKey, '').trim();
              if (store.get(`verdict:${r.id}:${n}`, '') !== 'kill' && !notes) { nb.textContent = 'Type what to change first'; setTimeout(() => { nb.textContent = "Add to tonight's builds"; }, 2500); row.querySelector('textarea')?.focus(); return; }
              copy(PROMPTS.night(o.name, PROMPTS.way(r, c, notes, o, n, pr)), nb).then((ok) => { if (ok) sentIn(fbKey, `${o.name} for tonight's builds`, redrawIdeas); });
            });
            const col = mk('div', 'pcol'); col.append(go, nb); row.append(txt, pct, col);
          } else row.append(txt, pct, go);
          wl.append(row);
        });
        body.append(block(`${opts.length} ways to build it, each with its own confidence. Prototype copies a prompt that builds that way in its own folder`, wl));
      }
      const btns = [['iterate', 'Iterate with Claude'], ['variants', '3 variants']];
      if (!opts.length) btns.push(['prototype', 'Prototype it']);
      for (const [k, label] of btns) {
        const b = mk('button', 'btn', label); b.type = 'button';
        b.addEventListener('click', () => copy(PROMPTS[k](r, c, ta.value.trim()), b));
        bar.append(b);
      }
      bar.append(mk('span', 'muted', 'Copies a prompt; paste it into Claude Code, where the game-scout skill updates this idea and rebuilds this page.'));
      const pre = mk('pre', 'prompt'); pre.hidden = true;
      it.append(ta, bar, pre);
      let hist = [];
      try { hist = JSON.parse(r.history_json || '[]'); } catch {}
      if (hist.length) {
        const hd = mk('details', 'hist'); hd.append(mk('summary', 'lab', `Earlier versions (${hist.length})`));
        for (const h of [...hist].reverse()) { const p = mk('p', 'ev'); p.append(mk('b', '', `v${h.version} · ${h.idea} · ${h.total}/25: `), h.logline || h.pitch || ''); hd.append(p); }
        body.append(hd);
      }
      body.append(it);
      det.append(sum, body);
      el.append(det);
    }
  };
  dash.draw('ideas', drawIdeas('ideas'));
  dash.draw('roblox_ideas', drawIdeas('roblox_ideas'));
  dash.draw('mobile_ideas', drawIdeas('mobile_ideas'));
  dash.draw('streamer_ideas', drawIdeas('streamer_ideas'));

  // ---------- top 10 to prototype, by the numbers (cross/top10.mjs)
  const httpsImg = (u) => /^https:\/\/[^\s"'<>]+$/.test(u || '');
  const hoverLink = (g) => {
    const a = mk('a', 'gm', g.name); const u = safeUrl(g.url); if (u) { a.href = u; a.target = '_blank'; a.rel = 'noopener'; }
    a.addEventListener('mouseenter', () => showCard(a, g)); a.addEventListener('mouseleave', hideCard);
    return a;
  };
  const drawTop = (src) => (el) => {
    const rows = DATA[src] || [];
    if (!rows.length) { el.textContent = 'Not collected in this run.'; el.className = 'muted'; return; }
    const t = mk('table', 'tops'), tb = mk('tbody');
    const row = (r) => {
      const tr = mk('tr'); tr.append(mk('td', 'rk', r.rank));
      const ti = mk('td'); if (httpsImg(r.img)) { const im = mk('img', src === 'top_roblox' ? 'sq' : ''); im.src = r.img; im.alt = ''; im.addEventListener('error', () => im.remove()); ti.append(im); } tr.append(ti);
      const main = mk('td');
      main.append(hoverLink({ name: r.name, url: r.url, img: r.img, platform: src === 'top_roblox' ? 'Roblox' : 'Steam', detail: String(r.facts || '').split(' · ') }), ' ', mk('span', 'vchip ' + r.verdict, r.verdict));
      const tch = streamChip(r); if (tch) main.append(' ', tch);
      main.append(mk('div', 'why', r.why));
      if (r.streamer_why) main.append(mk('div', 'why', 'Streamers: ' + r.streamer_why));
      if (r.similar_examples) main.append(mk('div', 'why', (src === 'top_roblox' ? 'Closest: ' : 'Similar breakouts: ') + r.similar_examples));
      main.append(mk('div', 'parts', `demand ${r.demand} · momentum ${r.momentum} · room ${r.room} · odds ${r.odds}`));
      tr.append(main, mk('td', 'scr', r.score));
      return tr;
    };
    rows.filter((r) => r.list !== 'crowded').forEach((r) => tb.append(row(r)));
    const crowded = rows.filter((r) => r.list === 'crowded');
    if (crowded.length) { const h = mk('tr', 'crowdhead'), td = mk('td', '', 'Popular, but saturated: most-played games whose kind is crowded'); td.colSpan = 4; h.append(td); tb.append(h); crowded.forEach((r) => tb.append(row(r))); }
    t.append(tb); el.replaceChildren(t);
  };
  dash.draw('topSteam', drawTop('top_steam'));
  dash.draw('topRoblox', drawTop('top_roblox'));

  // ---------- has this game been made? (ask.mjs → data/asks.json): copy a prompt; the answers show after a rebuild
  const ASKS = window.GS_ASKS || [];
  const VERD = { made: 'already made', similar: 'similar games exist', 'not found': 'nothing close found' };
  PROMPTS.ask = (q, parent) => parent
    ? `Use the game-scout skill to answer a follow-up on the "Has this game been made?" question ${parent.id} ("${parent.q}").${dirNote}\n\nFollow-up: ${q}`
    : `Use the game-scout skill to check whether this game has been made, and whether the market wants it.${dirNote}\n\nThe game: ${q}${vidNote()}`;
  const vidNote = () => { const v = (document.getElementById('askvid')?.value || '').trim(); return v ? `\n\nReference videos (watch them first): ${v}` : ''; };
  // prototyping a question's idea: "Just make it" (no search), Prototype after the search, Next round, Research later
  PROMPTS.askMake = (q) => `Use the game-scout skill to make my own game idea (Make it): check whether it has been made and whether the market wants it, then prototype it.${dirNote}\n\nThe game: ${q}${vidNote()}`;
  PROMPTS.askProto = (a, notes, pr) => pr
    ? `Use the game-scout skill to do the next round of the prototype for my "Has this game been made?" idea ${a.id} ("${a.q}").${dirNote} The prototype is in the folder "${pr.dir}" (round ${pr.round || 1} so far). Read its PROTOTYPE.md, add these notes to it as round ${(Number(pr.round) || 1) + 1}, make the changes, and record the new state. Keep it local unless my notes ask for a public link.\n\nMy notes:\n${notes || '(none: fix what is weakest and make the hook land faster)'}`
    : `Use the game-scout skill to prototype my "Has this game been made?" idea ${a.id}.${dirNote}\n\nThe game: ${a.q}${notes ? `\n\nMy notes:\n${notes}` : ''}`;
  // queue a build for tonight instead of now (night.mjs); the session confirms it in chat
  PROMPTS.night = (name, build) => `Use the game-scout skill to add this build to tonight's builds for "${name}", and tell me when it is added.${dirNote}\n\nThe build:\n${build}`;
  PROMPTS.askResearch = (a) => `Use the game-scout skill to research games like my "Has this game been made?" idea ${a.id} (it was made without the search).${dirNote}\n\nThe game: ${a.q}`;
  (() => {
    const form = document.getElementById('askform'), inp = document.getElementById('askq');
    if (!form) return;
    form.addEventListener('submit', (e) => { e.preventDefault(); if (inp.value.trim()) copy(PROMPTS.ask(inp.value.trim()), form.querySelector('button')); });
    const mkb = document.getElementById('askmake');
    mkb?.addEventListener('click', () => { if (inp.value.trim()) copy(PROMPTS.askMake(inp.value.trim()), mkb); else inp.focus(); });
    const peek = document.getElementById('askpeek'); if (peek) peek.textContent = ASKS.length ? `${ASKS.length} asked` : '';
  })();
  // ---------- Prototypes from games: every game-<slug> in data/prototypes.json, with the same buttons as a way's prototype
  dash.draw('gameprotos', (el) => {
    const list = Object.entries(PROTOS).filter(([id, w]) => /^game-/.test(id) && w?.[1]).sort((a, b) => String(b[1][1].at || '').localeCompare(String(a[1][1].at || '')));
    const sec = document.getElementById('gameprotos'); if (sec) sec.hidden = !list.length;
    const pk = document.getElementById('gppeek'); if (pk) pk.textContent = list.length ? `${list.length} game${list.length > 1 ? 's' : ''}` : '';
    const redo = () => dash.draw('gameprotos');
    el.replaceChildren(...list.map(([id, w]) => {
      const pr = w[1], g = pr.game || { name: id.replace(/^game-/, '').replace(/-/g, ' ') };
      const fbKey = `fb:${id}:1`, vk = `verdict:${id}:1`, cur = store.get(vk, '');
      const box = mk('div', 'way'); box.id = 'gp-' + id;
      const txt = mk('div', 'wtxt');
      const head = mk('div', 'gphead'); head.append(safeUrl(g.url) ? link(g.url, g.name) : mk('b', '', g.name), mk('span', 'muted', g.platform || ''));
      const line = mk('div', 'pline');
      line.append(mk('span', 'chip pst ' + (pr.status || 'building'), PSTATE[pr.status] || 'Building'));
      if (pr.dir && !/^([a-z]:|\/)/i.test(pr.dir)) { const lp = mk('a', '', 'Play it ↗'); lp.href = (META.where === 'history' ? '../../' : '../') + pr.dir.replace(/\/?$/, '/') + 'index.html'; lp.target = '_blank'; line.append(lp); }
      if (safeUrl(pr.link)) line.append(link(pr.link, 'Public link ↗'));
      else {
        const pb = mk('button', 'btn xs', 'Get public link'); pb.type = 'button';
        pb.addEventListener('click', async () => { if (await copy(PROMPTS.gamePublish(id, pr, store.get(fbKey, '').trim()), pb)) sentIn(fbKey, `public link for a game like ${g.name}`, redo); });
        line.append(pb);
      }
      line.append(mk('span', 'muted', 'Verdict:'));
      for (const [v, lab, tip] of VERDICTS) { const vb = mk('button', 'btn xs' + (cur === v ? ' on' : ''), lab); vb.type = 'button'; vb.title = tip; vb.addEventListener('click', () => { store.set(vk, cur === v ? '' : v); redo(); }); line.append(vb); }
      txt.append(head, line, mk('div', 'pdir muted', [pr.note, `round ${pr.round || 1}`, pr.dir].filter(Boolean).join(' · ')));
      if (cur !== 'kill') {
        const fb = mk('div', 'fbbox'), fta = mk('textarea'); fta.rows = 3; fta.value = store.get(fbKey, '');
        fta.placeholder = 'What should change in the next round? Type it or press Talk, then press Next round.';
        fta.addEventListener('input', () => store.set(fbKey, fta.value));
        const fbar = mk('div', 'fbbar'); fbar.append(micButton(fta, (v) => store.set(fbKey, v)), mk('span', 'muted', 'Next round, on the right, copies a prompt with this.'));
        fb.append(fta, fbar); txt.append(fb);
      }
      const need = (b, label) => { b.textContent = 'Type what to change first'; setTimeout(() => { b.textContent = label; }, 2500); box.querySelector('textarea')?.focus(); };
      const go = mk('button', 'btn pgo', 'Next round'); go.type = 'button';
      go.addEventListener('click', () => { const notes = store.get(fbKey, '').trim(); if (cur !== 'kill' && !notes) return need(go, 'Next round'); copy(PROMPTS.gameRound(id, pr, notes), go).then((ok) => { if (ok) sentIn(fbKey, `next round of a game like ${g.name}`, redo); }); });
      const nb = mk('button', 'btn xs', "Add to tonight's builds"); nb.type = 'button';
      nb.addEventListener('click', () => { const notes = store.get(fbKey, '').trim(); if (cur !== 'kill' && !notes) return need(nb, "Add to tonight's builds"); copy(PROMPTS.night(`Like ${g.name}`, PROMPTS.gameRound(id, pr, notes)), nb).then((ok) => { if (ok) sentIn(fbKey, `a game like ${g.name} for tonight's builds`, redo); }); });
      const col = mk('div', 'pcol'); col.append(go, nb);
      box.append(txt, col);
      return box;
    }));
  });

  dash.draw('asks', (el) => {
    const when = (iso) => new Date(iso).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    const turn = (t, i) => {
      const d = mk('div', 'turn'); if (i) d.append(mk('div', 'qq', t.q));
      if (!i && t.videos?.length) d.append(mk('div', 'lbl', 'Videos: ' + t.videos.join(' · ')));
      const an = t.answer || {};
      if (an.status === 'none') d.append(mk('div', 'muted', 'Not researched: made without the search.'));
      else if (an.status !== 'done') d.append(mk('span', 'vchip pending', "waiting for Claude's web search"));
      else {
        const tags = mk('div');
        if (an.verdict) tags.append(mk('span', 'vchip ' + an.verdict.replace(' ', ''), VERD[an.verdict] || an.verdict), ' ');
        if (an.crowded) tags.append(mk('span', 'vchip ' + an.crowded, an.crowded));
        if (an.market) tags.append(' ', mk('span', 'vchip mkt-' + an.market, 'market: ' + an.market));
        const asr = an.streamer?.parts ? (() => { const p = an.streamer.parts, sc = Object.values(p).reduce((a, b) => a + (Number(b) || 0), 0) * 2; return { streamer: sc, streamer_rating: sc >= 80 ? 'Streamer magnet' : sc >= 65 ? 'Good for streams' : sc >= 50 ? 'Some streamers' : 'Not a streaming game', streamer_parts: JSON.stringify(p), streamer_why: an.streamer.why || '' }; })() : null;
        const ach = asr && streamChip(asr); if (ach) tags.append(' ', ach);
        d.append(tags, mk('div', 'sumt', an.summary));
        if (an.market_why) { const mw = mk('div', 'sumt'); mw.append(mk('b', '', 'Market: '), an.market_why); d.append(mw); }
        if (asr) { const sw = mk('div', 'sumt'); sw.append(mk('b', '', `Streamers ${asr.streamer}/100 (${asr.streamer_rating}): `), asr.streamer_why); d.append(sw); }
        if (an.games?.length) { d.append(mk('div', 'lbl', 'From the web')); const ul = mk('ul'); for (const g of an.games) { const li = mk('li'); li.append(hoverLink({ ...g, blurb: g.note }), mk('span', 'muted', ` · ${g.platform}${g.note ? ' — ' + g.note : ''}`)); ul.append(li); } d.append(ul); }
      }
      if (t.local?.length) { d.append(mk('div', 'lbl', "In this run's data")); const ul = mk('ul'); for (const g of t.local) { const li = mk('li'); li.append(hoverLink(g), mk('span', 'muted', ` · ${g.platform} · ${(g.detail || []).join(' · ')}`)); ul.append(li); } d.append(ul); }
      return d;
    };
    el.replaceChildren(...ASKS.map((a) => {
      const det = mk('details', 'ask'), sm = mk('summary');
      sm.append(mk('b', '', a.q));
      const pr = (PROTOS['ask-' + a.id] || {})[1];
      if (pr) { const pb0 = mk('span', 'chip pst ' + (pr.status || 'building'), 'prototype · ' + (PSTATE[pr.status] || 'Building')); pb0.title = [pr.note, pr.dir].filter(Boolean).join(' · '); sm.append(pb0); }
      if (a.answer?.verdict) sm.append(mk('span', 'vchip ' + a.answer.verdict.replace(' ', ''), VERD[a.answer.verdict] || a.answer.verdict));
      sm.append(mk('span', 'when', when(a.at) + (a.follow?.length ? ` · ${a.follow.length} follow-up${a.follow.length > 1 ? 's' : ''}` : '')));
      const body = mk('div', 'body');
      [a, ...(a.follow || [])].forEach((t, i) => body.append(turn(t, i)));
      const fu = mk('form', 'fu'), fi = mk('input'); fi.placeholder = 'Follow-up question about this game'; fi.maxLength = 500;
      const go = mk('button', 'btn', 'Copy follow-up prompt'); go.type = 'submit';
      fu.addEventListener('submit', (e) => { e.preventDefault(); if (fi.value.trim()) copy(PROMPTS.ask(fi.value.trim(), a), go); });
      // prototype it once the search is done (or skipped); research one made without the search
      const acts = mk('div', 'pline');
      if (a.answer?.status === 'none') { const rb = mk('button', 'btn xs', 'Research games like it'); rb.type = 'button'; rb.title = 'Copies a prompt that searches for games like it'; rb.addEventListener('click', () => copy(PROMPTS.askResearch(a), rb)); acts.append(rb); }
      if (pr) {
        if (pr.dir && !/^([a-z]:|\/)/i.test(pr.dir)) { const lp = mk('a', '', 'Play it ↗'); lp.href = (META.where === 'history' ? '../../' : '../') + pr.dir.replace(/\/?$/, '/') + 'index.html'; lp.target = '_blank'; acts.append(lp); }
        if (safeUrl(pr.link)) acts.append(link(pr.link, 'Public link ↗'));
      }
      const fbKey = 'fb:ask-' + a.id;
      if (a.answer?.status === 'none' || a.answer?.status === 'done' || pr) {
        const pg = mk('button', 'btn xs', pr ? 'Next round' : 'Prototype it'); pg.type = 'button';
        pg.title = pr ? 'Copies a prompt that sends the notes below to the same game' : 'Copies a prompt that builds it as a game on your computer';
        pg.addEventListener('click', () => {
          if (pr && !store.get(fbKey, '').trim()) { pg.textContent = 'Type what to change first'; setTimeout(() => { pg.textContent = 'Next round'; }, 2500); body.querySelector('textarea')?.focus(); return; }
          copy(PROMPTS.askProto(a, store.get(fbKey, '').trim(), pr), pg).then((ok) => { if (ok && pr) sentIn(fbKey, 'the next round', () => dash.draw('asks')); });
        }); acts.append(pg);
        if (pr) {
          const nb = mk('button', 'btn xs', "Add to tonight's builds"); nb.type = 'button'; nb.title = 'Copies a prompt that queues this next round to be built tonight';
          nb.addEventListener('click', () => {
            const notes = store.get(fbKey, '').trim();
            if (!notes) { nb.textContent = 'Type what to change first'; setTimeout(() => { nb.textContent = "Add to tonight's builds"; }, 2500); body.querySelector('textarea')?.focus(); return; }
            copy(PROMPTS.night(a.answer?.title || 'ask-' + a.id, PROMPTS.askProto(a, notes, pr)), nb).then((ok) => { if (ok) sentIn(fbKey, "tonight's builds", () => dash.draw('asks')); });
          }); acts.append(nb);
        }
      }
      if (acts.childNodes.length) {
        body.append(acts);
        if (pr) { const fta = mk('textarea'); fta.rows = 2; fta.placeholder = 'What should change in the next round? Type it or press Talk, then press Next round.'; fta.value = store.get(fbKey, ''); fta.addEventListener('input', () => store.set(fbKey, fta.value)); fta.style.width = '100%'; const fbar = mk('div', 'fbbar'); fbar.append(micButton(fta, (v) => store.set(fbKey, v))); body.append(fta, fbar); }
      }
      fu.append(fi, go); body.append(fu);
      det.append(sm, body); return det;
    }));
  });

  // ---------- genre × platform heatmaps
  dash.draw('heat', (el) => {
    const STORES = ['Roblox', 'Google Play', 'App Store', 'Steam'];
    const have = (DATA.platforms || []).map((x) => x.platform);
    // "*web": every platform that isn't a store, so a newly added site shows up without editing the page
    const PLATS = el.dataset.plats === '*web' ? have.filter((p) => !STORES.includes(p)) : (el.dataset.plats || '').split(',').filter((p) => have.includes(p));
    const table = el.closest('table');
    const head = table.querySelector('thead tr');
    head.replaceChildren(mk('th', '', 'Kind of game'), ...PLATS.map((p) => mk('th', 'n', p)));
    const all = DATA.genres || [];
    const d = all.filter((r) => PLATS.includes(r.platform));
    el.replaceChildren();
    if (!d.length) { emptyRow(el, 2, 'No data for these platforms.'); return; }
    const cell = new Map(d.map((r) => [r.platform + '|' + r.group, r]));
    const groups = [...new Set(d.map((r) => r.group))].filter((g) => g !== 'Other');
    const avg = (g) => d3.mean(PLATS, (p) => num(cell.get(p + '|' + g)?.share_pct) || 0);
    groups.sort((a, b) => avg(b) - avg(a)); if (d.some((r) => r.group === 'Other')) groups.push('Other');
    const max = d3.max(d, (r) => num(r.share_pct)) || 1;
    for (const g of groups) {
      const tr = el.insertRow(); tr.insertCell().textContent = g;
      for (const p of PLATS) {
        const td = tr.insertCell(); td.className = 'c';
        const r = cell.get(p + '|' + g);
        if (!r) { td.textContent = '—'; td.classList.add('muted'); continue; }
        const v = num(r.share_pct);
        td.style.background = `color-mix(in srgb, ${dash.colors[0]} ${Math.round(6 + 60 * Math.sqrt(v / max))}%, transparent)`;
        td.append(mk('span', 'v', d3.format('.1f')(v) + '%'));
        const bits = [];
        if (r.new_share_pct !== '' && r.new_share_pct != null) bits.push(`new ${d3.format('.0f')(num(r.new_share_pct))}%`);
        if (r.growth_30d_pct !== '' && r.growth_30d_pct != null) bits.push(`${pctTxt(r.growth_30d_pct)} 30d`);
        if (bits.length) td.append(mk('small', '', bits.join(' · ')));
        td.title = `${r.games} games · top: ${r.top_games}`;
      }
    }
  });

  // ---------- Steam
  dash.draw('combos', (el) => {
    const rows = (DATA.combos || []).slice(0, 20);
    el.replaceChildren();
    if (!rows.length) { el.append(mk('p', 'muted', 'Not enough Steam releases in this window to rank tag pairs.')); return; }
    const avg = num(summary.hit_rate_pct);
    const max = d3.max(rows, (r) => num(r.hit_rate_pct)) || 1;
    for (const r of rows) {
      const v = num(r.hit_rate_pct);
      const row = mk('div', 'bar'); const lab = mk('div', 'lab', r.combo); const tr = mk('div', 'track');
      const f = mk('div', 'fill'); f.style.width = (70 * v / max) + '%'; f.style.background = dash.colors[0];
      const a = mk('div', 'avg'); a.style.left = (70 * avg / max) + '%';
      const n = mk('div', 'num', `${d3.format('.1f')(v)}% · ${fmtInt(num(r.hits))} of ${fmtInt(num(r.releases))}`); n.style.left = (70 * v / max) + '%';
      tr.append(f, a, n); row.append(lab, tr); el.append(row);
    }
  });
  dash.draw('scatter', (el) => {
    const rows = (DATA.tags || []).map((r) => ({ ...r, x: num(r.releases), y: num(r.hit_rate_pct), h: num(r.hits) })).filter((r) => r.x > 0);
    el.replaceChildren();
    if (!rows.length || !el.clientWidth) return;
    const avg = num(summary.hit_rate_pct);
    const W = Math.max(280, el.clientWidth - 32), H = Math.max(300, Math.min(460, W * 0.6));
    const m = { t: 12, r: 16, b: 36, l: 44 };
    const x = d3.scaleLog().domain(d3.extent(rows, (r) => r.x)).nice().range([m.l, W - m.r]);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => r.y) * 1.08 || 1]).nice().range([H - m.b, m.t]);
    const r = d3.scaleSqrt().domain([0, d3.max(rows, (q) => q.h) || 1]).range([2, 14]);
    const svg = d3.select(el).append('svg').attr('viewBox', `0 0 ${W} ${H}`).attr('role', 'img').attr('aria-label', 'Steam tags: releases against breakout rate');
    svg.append('g').attr('transform', `translate(0,${H - m.b})`).call(d3.axisBottom(x).ticks(Math.max(2, Math.floor(W / 110)), '~s'));
    svg.append('g').attr('transform', `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(6).tickFormat((v) => v + '%'));
    svg.selectAll('.domain, .tick line').style('stroke', 'var(--axis)');
    svg.append('line').attr('x1', m.l).attr('x2', W - m.r).attr('y1', y(avg)).attr('y2', y(avg)).style('stroke', 'var(--muted)').style('stroke-dasharray', '4 3');
    svg.append('text').attr('x', W - m.r).attr('y', H - 4).attr('text-anchor', 'end').text('Releases (log scale)');
    const tip = mk('div', 'tip'); tip.hidden = true; el.append(tip);
    svg.append('g').selectAll('circle').data(rows).join('circle')
      .attr('cx', (q) => x(q.x)).attr('cy', (q) => y(q.y)).attr('r', (q) => r(q.h))
      .style('fill', (q) => (q.broad === 'yes' ? 'var(--muted)' : dash.colors[0])).style('fill-opacity', 0.55).style('stroke', (q) => (q.broad === 'yes' ? 'var(--muted)' : dash.colors[0]))
      .on('pointerenter pointermove', (ev, q) => {
        tip.replaceChildren(mk('b', '', q.tag), mk('br'), `${d3.format('.1f')(q.y)}% break out · ${fmtInt(q.h)} of ${fmtInt(q.x)} games`, mk('br'), `Breakouts' revenue (est.) ${money(num(q.hit_revenue))}`);
        tip.hidden = false; const [px, py] = d3.pointer(ev, el);
        tip.style.left = Math.max(0, Math.min(px + 12, el.clientWidth - 250)) + 'px'; tip.style.top = (py + 12) + 'px';
      }).on('pointerleave', () => { tip.hidden = true; });
    const placed = [];
    const minX = d3.quantile(rows.map((q) => q.x).sort(d3.ascending), 0.5);
    const lab = rows.filter((q) => q.broad !== 'yes' && q.x >= minX).sort((a, b) => b.y - a.y).filter((q) => {
      const lx = x(q.x) + r(q.h) + 3, ly = y(q.y) + 4, lw = 6.2 * q.tag.length;
      if (lx + lw > W - 4) return false;
      if (placed.some((p) => Math.abs(p.y - ly) < 13 && lx < p.x + p.w + 4 && p.x < lx + lw + 4)) return false;
      placed.push({ x: lx, y: ly, w: lw }); return true;
    }).slice(0, W < 500 ? 5 : 10);
    svg.append('g').selectAll('text').data(lab).join('text').attr('x', (q) => x(q.x) + r(q.h) + 3).attr('y', (q) => y(q.y) + 4).text((q) => q.tag);
  });
  const hitsRows = () => filter('hits', bySelect(DATA.hits || [], document.getElementById('sort')?.value || 'reviews'));
  dash.draw('count', (el) => { el.textContent = countText(hitsRows(), 150); });
  dash.draw('hitsTable', (el) => {
    const rows = sortH('hits', hitsRows());
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 9, 'No games match.'); return; }
    for (const r of rows.slice(0, 150)) {
      const tr = el.insertRow();
      const n = tr.insertCell(); n.append(link(r.url, r.name)); if (r.blurb) n.title = r.blurb;
      tr.insertCell().textContent = r.released;
      const c = (v, cls = 'n') => { const td = tr.insertCell(); td.className = cls; td.textContent = v; };
      c(fmtInt(num(r.reviews))); c(r.positive_pct ? r.positive_pct + '%' : '—');
      c(num(r.price) > 0 ? '$' + d3.format('.2f')(num(r.price)) : 'Free'); c(num(r.est_revenue) > 0 ? money(num(r.est_revenue)) : '—');
      c(r.team, ''); c(r.multiplayer, ''); c(r.tags, 'muted');
    }
  });

  // ---------- Roblox
  dash.draw('rstyles', (el) => {
    const all = DATA.roblox_styles || [];
    const rows = sortH('rstyles', filter('rstyles', all));
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 8, 'No kinds of game match.'); return; }
    const max = d3.max(all, (r) => num(r.share_pct)) || 1;
    for (const r of rows) {
      const tr = el.insertRow();
      const rk = tr.insertCell(); rk.className = 'n'; rk.textContent = r.rank;
      const s = tr.insertCell(); s.append(mk('div', '', r.style), mk('div', 'muted', r.group));
      const p = tr.insertCell(); p.className = 'n'; p.textContent = short(num(r.players_now));
      const sh = tr.insertCell(); sh.className = 'n'; const v = num(r.share_pct);
      sh.style.background = `color-mix(in srgb, ${dash.colors[0]} ${Math.round(6 + 60 * Math.sqrt(v / max))}%, transparent)`; sh.textContent = d3.format('.1f')(v) + '%';
      const g = tr.insertCell(); g.className = 'n'; g.textContent = pctTxt(r.growth_30d_pct); if (Number.isFinite(num(r.growth_30d_pct))) g.classList.add(num(r.growth_30d_pct) >= 0 ? 'up' : 'down');
      const nw = tr.insertCell(); nw.className = 'n'; nw.textContent = r.new_share_pct !== '' ? d3.format('.0f')(num(r.new_share_pct)) + '%' : '—';
      const gm = tr.insertCell(); gm.className = 'n'; gm.textContent = r.games;
      const tg = tr.insertCell(); let top = []; try { top = JSON.parse(r.top_json || '[]'); } catch {}
      top.forEach((x, i) => { if (i) tg.append(mk('span', 'muted', ' · ')); tg.append(link(x.url, x.name), mk('span', 'muted', ` ${short(num(x.players))}`)); });
    }
  });
  const rgRows = () => filter('rgames', bySelect(DATA.roblox_games || [], document.getElementById('gsort')?.value || 'players_now'));
  dash.draw('gcount', (el) => { el.textContent = countText(rgRows(), 200); });
  dash.draw('rgames', (el) => {
    const rows = sortH('rgames', rgRows());
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 8, 'No games match.'); return; }
    for (const r of rows.slice(0, 200)) {
      const tr = el.insertRow();
      const n = tr.insertCell(); n.append(link(r.url, r.name)); if (r.creator) n.append(mk('div', 'muted', r.creator));
      tr.insertCell().textContent = r.style || '—';
      const p = tr.insertCell(); p.className = 'n'; p.textContent = short(num(r.players_now));
      const g = tr.insertCell(); g.className = 'n'; g.textContent = pctTxt(r.growth_30d_pct); if (Number.isFinite(num(r.growth_30d_pct))) g.classList.add(num(r.growth_30d_pct) >= 0 ? 'up' : 'down');
      const v = tr.insertCell(); v.className = 'n'; v.textContent = short(num(r.visits));
      tr.insertCell().textContent = r.created || '—';
      const l = tr.insertCell(); l.className = 'n'; l.textContent = r.like_pct !== '' ? r.like_pct + '%' : '—';
      const m = tr.insertCell(); m.className = 'n'; m.textContent = r.max_players || '—';
    }
  });

  // ---------- App Store and Google Play: summary numbers, standout lists, categories and every game on the charts
  function mobileSection(s) {
    const metric = s === 'ios' ? 'ratings' : 'installs';
    const all = DATA[s + '_games'] || [], vs = all[0]?.vs_date || '';
    const n = num, val = (id) => document.getElementById(s + id)?.value || '';
    const moveTxt = (r) => (r.new_on_charts === 'yes' ? 'entered' : r.move === '' ? '' : n(r.move) > 0 ? `+${r.move}` : n(r.move) < 0 ? String(r.move) : '=');
    dash.draw(s + 'Vs', (el) => { el.textContent = vs ? `Moves compare with the run of ${vs}.` : 'Moves show from the second run on.'; });
    dash.draw(s + 'Stats', (el) => {
      el.replaceChildren();
      const rows = DATA[s + '_games'] || [];
      const t = [['Games on the charts', rows.length], ['New games on the charts (under 6 months)', rows.filter((r) => r.is_new === 'yes').length],
        ['New games in the all-games top grossing', rows.filter((r) => r.is_new === 'yes' && r.top_grossing !== '').length]];
      if (vs) t.push([`Entered the charts since ${vs}`, rows.filter((r) => r.new_on_charts === 'yes').length], [`Climbed 10+ places since ${vs}`, rows.filter((r) => n(r.move) >= 10).length]);
      for (const [k, x] of t) { const c = mk('div', 'card tile'); c.append(mk('div', 'k', k), mk('div', 'v', fmtInt(x))); el.append(c); }
    });
    dash.draw(s + 'New', (el) => {
      const d = DATA[s + '_games'] || [];
      el.replaceChildren();
      const best = (r) => Math.min(n(r.top_grossing) || 999, n(r.top_free) || 999, n(r.top_paid) || 999) * 1000 + n(r.rank);
      const lists = [
        ['New games highest on the charts', d.filter((r) => r.is_new === 'yes').sort((a, b) => best(a) - best(b)), (r) => `${r.chart} #${r.rank} · ${r.released}`],
        [vs ? `Biggest climbs since ${vs}` : '', d.filter((r) => n(r.move) > 0).sort((a, b) => n(b.move) - n(a.move)), (r) => `+${r.move} to #${r.rank} on ${r.chart}`],
        [vs ? `Entered the charts since ${vs}` : '', d.filter((r) => r.new_on_charts === 'yes').sort((a, b) => best(a) - best(b)), (r) => `${r.chart} #${r.rank}`],
        ['Charting in the most other countries', d.filter((r) => n(r.countries) > 0).sort((a, b) => n(b.countries) - n(a.countries) || best(a) - best(b)), (r) => `${r.countries} of 9 · ${r.countries_list}`],
      ];
      for (const [title, rows, line] of lists) {
        if (!title || !rows.length) continue;
        const box = mk('div', 'card wsite'); box.append(mk('div', 'wh', title));
        const ol = mk('ol');
        for (const r of rows.slice(0, 8)) { const li = mk('li'); li.append(link(r.url, r.name), mk('span', 'muted', ` · ${line(r)}${r.multiplayer === 'yes' ? ' · MP' : ''}`)); ol.append(li); }
        box.append(ol); el.append(box);
      }
    });
    dash.draw(s + 'Kinds', (el) => {
      const d = DATA[s + '_kinds'] || [];
      el.replaceChildren();
      if (!d.length) { emptyRow(el, 12, 'No categories in this run.'); return; }
      const max = d3.max(d, (r) => n(r.size)) || 1;
      for (const r of sortH(s + 'k', filter(s + 'k', d))) {
        const tr = el.insertRow();
        const rk = tr.insertCell(); rk.className = 'n'; rk.textContent = r.rank;
        const c = tr.insertCell(); c.append(mk('div', '', r.category), mk('div', 'muted', r.group));
        const cell = (txt) => { const td = tr.insertCell(); td.className = 'n'; td.textContent = txt; return td; };
        cell(r.games);
        const sz = cell(short(n(r.size)));
        sz.style.background = `color-mix(in srgb, ${dash.colors[0]} ${Math.round(6 + 60 * Math.sqrt(n(r.size) / max))}%, transparent)`;
        cell(r.new_games); cell(r.new_in_grossing);
        cell(r.grossing_top10_age_yrs !== '' ? `${r.grossing_top10_age_yrs} yrs` : '—');
        cell(r.multiplayer_pct !== '' ? r.multiplayer_pct + '%' : '—');
        cell(r.avg_rating !== '' ? d3.format('.1f')(n(r.avg_rating)) : '—');
        cell(r.climbers !== '' ? r.climbers : '—'); cell(r.entered !== '' ? r.entered : '—');
        const lead = tr.insertCell(); lead.className = 'mlead';
        for (const [k, f] of [['Grossing', 'top_grossing_json'], ['Free', 'top_free_json'], ['New', 'top_new_json']]) {
          let top = []; try { top = JSON.parse(r[f] || '[]'); } catch { top = []; }
          if (!top.length) continue;
          const row = mk('div'); row.append(mk('b', '', k + ': '));
          top.forEach((x, i) => { if (i) row.append(mk('span', 'muted', ' · ')); row.append(link(x.url, x.name)); });
          lead.append(row);
        }
      }
    });
    const rowsNow = () => {
      const chart = val('chart'), moves = val('moves'), k = val('sort'), nv = (v) => (v === '' || v == null ? -Infinity : num(v));
      const rows = filter(s + 'g', DATA[s + '_games'] || []).filter((r) => (!chart || r[chart] !== '')
        && (!moves || (moves === 'entered' ? r.new_on_charts === 'yes' : moves === 'up' ? n(r.move) >= 10 : n(r.move) <= -10)));
      if (!k) return chart ? rows.sort((a, b) => n(a[chart]) - n(b[chart])) : rows;
      return rows.sort(k === 'released' ? (a, b) => String(b.released).localeCompare(String(a.released)) : (a, b) => nv(b[k]) - nv(a[k]));
    };
    for (const id of ['chart', 'moves']) document.getElementById(s + id)?.addEventListener('change', () => redraw(s + 'g'));
    dash.draw(s + 'Count', (el) => { el.textContent = countText(rowsNow(), 200); });
    dash.draw(s + 'Games', (el) => {
      const rows = sortH(s + 'g', rowsNow());
      el.replaceChildren();
      if (!rows.length) { emptyRow(el, 12, 'No games match.'); return; }
      for (const r of rows.slice(0, 200)) {
        const tr = el.insertRow();
        const nm = tr.insertCell(); nm.append(link(r.url, r.name), adBtn(r.name, r.dev), mk('div', 'muted', r.dev)); if (r.blurb) nm.title = r.blurb;
        tr.insertCell().textContent = r.category || '—';
        const ch = tr.insertCell(); ch.className = 'n mrank'; ch.append(mk('div', '', `#${r.rank}`)); ch.title = r.chart;
        const mv = moveTxt(r); if (mv) ch.append(mk('div', mv === 'entered' || n(r.move) > 0 ? 'up' : n(r.move) < 0 ? 'down' : 'muted', mv));
        const al = tr.insertCell(); al.className = 'n mrank';
        const bits = [['grossing', r.top_grossing], ['free', r.top_free], ['paid', r.top_paid]].filter(([, x]) => x !== '');
        if (!bits.length) al.textContent = '—'; else for (const [kk, x] of bits) al.append(mk('div', '', `#${x} ${kk}`));
        const ra = tr.insertCell(); ra.className = 'n'; ra.textContent = r.rating !== '' ? d3.format('.1f')(n(r.rating)) : '—';
        if (s === 'android' && r.one_star_pct !== '') ra.title = `${r.one_star_pct}% one-star`;
        const m = tr.insertCell(); m.className = 'n'; m.textContent = r[metric] !== '' ? short(n(r[metric])) : '—';
        const pd = tr.insertCell(); pd.className = 'n'; pd.textContent = r.per_day !== '' ? short(n(r.per_day)) : '—';
        const rel = tr.insertCell(); rel.className = 'mrank'; rel.textContent = r.released || '—'; if (r.is_new === 'yes') rel.append(mk('div', 'muted', 'new'));
        const up = tr.insertCell(); up.className = 'mrank'; up.textContent = r.updated || '—'; if (r.days_since_update !== '') up.append(mk('div', 'muted', `${r.days_since_update} days ago`));
        const mo = tr.insertCell();
        mo.append(mk('div', '', [n(r.price) > 0 ? `$${r.price}` : 'Free', r.iap === 'yes' ? 'in-app' : '', r.ads === 'yes' ? 'ads' : ''].filter(Boolean).join(' · ')));
        if (r.iap_detail) { mo.title = r.iap_detail; mo.append(mk('div', 'muted', s === 'ios' ? r.iap_detail.split(' · ').slice(0, 2).join(' · ') : r.iap_detail.replace(/ per item$/, ''))); }
        const co = tr.insertCell(); co.className = 'n'; co.textContent = n(r.countries) > 0 ? r.countries : '—'; if (r.countries_list) co.title = r.countries_list;
        tr.insertCell().textContent = r.multiplayer || '—';
      }
    });
    Object.assign(DRAWS, { [s + 'g']: [s + 'Games', s + 'Count'], [s + 'k']: [s + 'Kinds'] });
    SORTSEL[s + 'sort'] = s + 'g';
  }
  mobileSection('ios');
  mobileSection('android');

  // ---------- Ads: saved ad lookups (ads/lookup.mjs), the top mobile games' ads, TikTok's top game ads (ads/collect.mjs).
  // Pictures are files saved under out/img/ads (the ad sites' links expire); each tile opens the ad on its own site.
  const fmtDays = (d) => (d == null || d === '' ? '' : Number(d) === 0 ? 'started today' : `running ${d} day${Number(d) === 1 ? '' : 's'}`);
  function adTile({ img, lines, href, site }) {
    const t = mk('div', 'adtile'), m = mk(safeUrl(href) ? 'a' : 'div', 'admedia'), src = imgSrc(img);
    if (safeUrl(href)) { m.href = href; m.target = '_blank'; m.rel = 'noopener'; m.title = `Open on ${site}`; }
    if (src) { const im = mk('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; im.onerror = () => { im.remove(); m.prepend(mk('div', 'noimg', 'No picture')); }; m.append(im); } else m.append(mk('div', 'noimg', 'No picture'));
    const info = mk('div', 'adinfo');
    for (const l of lines) if (l) info.append(typeof l === 'string' ? mk('div', '', l) : l);
    if (safeUrl(href)) info.append(link(href, `Open on ${site} ↗`));
    t.append(m, info);
    return t;
  }
  const ttTile = (a) => {
    const likes = num(a.likes), ctr = a.ctr_pct !== undefined ? a.ctr_pct : a.ctr != null ? Math.round(a.ctr * 100) : '';
    const game = a.game ? (() => { const d = mk('div'); d.append('For ', link(a.game_url, a.game)); return d; })() : null;
    return adTile({ img: a.cover_local || a.img || a.cover, href: a.link, site: 'TikTok', lines: [mk('b', '', a.brand || '—'), a.title ? a.title.slice(0, 80) : '', game,
      [Number.isFinite(likes) ? `${short(likes)} likes` : '', ctr !== '' && ctr != null ? `CTR top ${Math.max(1, 100 - Number(ctr))}%` : '', a.budget ? `${a.budget} budget` : ''].filter(Boolean).join(' · '),
      [a.objective, a.seconds ? `${a.seconds}s` : '', (Array.isArray(a.seen_in) ? a.seen_in.join(' ') : a.seen_in) || ''].filter(Boolean).join(' · ')] });
  };
  const googleTile = (a) => adTile({ img: a.img_local || a.img, href: a.link, site: 'Google', lines: [mk('b', '', a.headline || a.app || a.format || 'Ad'), a.text || '',
    [a.app && a.headline ? a.app : '', a.format].filter(Boolean).join(' · '), `shown ${a.first}${a.last && a.last !== a.first ? ' to ' + a.last : ''}`] });
  PROMPTS.ads = (q, dev, again) => `Use the game-scout skill to look up ads for "${q}"${dev ? ` (developer ${dev})` : ''}${again ? ' again (refresh the saved lookup)' : ''}.${dirNote} Run ads/lookup.mjs for it, rebuild the dashboard, and tell me in a few lines what it runs on Meta, Google and TikTok.`;
  function drawAdResult(el, r) {
    el.replaceChildren();
    const head = mk('div', 'muted', `${r.earlier ? 'Earlier lookup: ' : ''}${r.q}${r.dev ? ` · ${r.dev}${r.dev_from && r.dev_from !== 'you' ? ` (developer from ${r.dev_from})` : ''}` : ' · developer not found'} · looked up ${new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })} `);
    const again = mk('button', 'btn xs', 'Look again'); again.type = 'button'; again.title = 'Copies a prompt that refreshes this lookup';
    again.addEventListener('click', () => copy(PROMPTS.ads(r.q, r.dev, true), again));
    head.append(again); el.append(head);
    const cols = mk('div', 'adcols');
    const me = mk('div', 'adsrc'); me.append(mk('h4', '', 'Meta (Facebook, Instagram)'));
    if (r.meta) {
      const n = r.meta.ads.length;
      const p = mk('div', '', n ? `${n} ads running now from ${r.meta.advertisers.join(', ')}; the oldest has run ${r.meta.oldest_days} days, ${r.meta.new_30d} started in the last 30 days. ` : 'No ads running now under this name. ');
      p.append(link(r.meta.link, `All ${fmtInt(num(r.meta.total) || 0)} ads that mention "${r.q}" ↗`)); me.append(p);
      // reach: people who saw each ad in the EU, the UK and Brazil (Meta publishes it there; not for the US)
      const rc = r.meta.reach, short = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k' : String(v));
      if (rc?.total) { const au = rc.audience; me.append(mk('div', 'adreach', `Reach in the EU, UK and Brazil: ${short(rc.total)} people across ${rc.ads} of ${n} ads, most reached first.${au ? ` Who saw them: ${au.female_pct}% women, ${au.ages.map((x) => `${x.age} (${x.pct}%)`).join(' and ')}; top countries ${au.countries.join(', ')}.` : ''} Meta publishes no reach for the US.`)); }
      else if (n) me.append(mk('div', 'muted', rc ? 'No reach numbers: these ads have not run in the EU, UK or Brazil, the only places Meta publishes reach.' : 'Reach was not read in this lookup: look it up again.'));
      const g = mk('div', 'adgrid');
      const top = r.meta.ads.filter((a) => a.reach?.total).slice(0, 3).map((a) => a.id);
      for (const a of r.meta.ads.slice(0, 24)) {
        const R = a.reach, where = R?.total ? [R.eu && `EU ${short(R.eu)}`, R.uk && `UK ${short(R.uk)}`, R.br && `BR ${short(R.br)}`].filter(Boolean).join(' · ') : '';
        const t = adTile({ img: a.img, href: a.link, site: 'Meta', lines: [R?.total ? mk('b', '', `${short(R.total)} reached${R.per_day ? ` · ${short(R.per_day)}/day` : ''}`) : '', where,
          R && !R.total ? 'not shown in the EU, UK or Brazil' : '', mk(R?.total ? 'span' : 'b', '', fmtDays(a.days)),
          `since ${a.started}${a.copies > 1 ? ` · ${a.copies} copies running` : a.versions ? ' · several versions' : ''}${a.video ? ' · video' : ''}`, a.text ? a.text.slice(0, 90) : ''] });
        if (top.includes(a.id)) { t.classList.add('adtop'); t.prepend(mk('div', 'adrank', `#${top.indexOf(a.id) + 1} most reached`)); }
        g.append(t);
      }
      me.append(g);
    } else me.append(mk('div', 'muted', r.browser === false ? 'Not read: Meta needs the optional headless browser (see the skill).' : 'Meta could not be read.'));
    const go = mk('div', 'adsrc'); go.append(mk('h4', '', 'Google (Search, YouTube, Play)'));
    if (r.google?.name) {
      const p = mk('div', '', `${r.google.name}: ${fmtInt(r.google.ads_min)}–${fmtInt(r.google.ads_max)} ads shown. `);
      p.append(link(r.google.link, 'All its ads ↗'));
      if (r.google.advertisers?.length > 1) p.append(mk('span', 'muted', ` · also ${r.google.advertisers.slice(1).map((a) => a.name).join(', ')}`));
      go.append(p);
      const g = mk('div', 'adgrid'); for (const a of r.google.ads.slice(0, 12)) g.append(googleTile(a)); go.append(g);
    } else go.append(mk('div', 'muted', r.google ? 'No Google advertiser with this name or developer.' : 'Google could not be read.'));
    const tk = mk('div', 'adsrc'); tk.append(mk('h4', '', 'TikTok top ads'));
    if (r.tiktok?.length) { const g = mk('div', 'adgrid'); for (const a of r.tiktok) g.append(ttTile(a)); tk.append(g); }
    else tk.append(mk('div', 'muted', "None of its ads are on TikTok's top ads lists read in the last ads run."));
    cols.append(me, go, tk); el.append(cols);
    const errs = (r.errors || []).filter((e) => !/skipped/.test(e)); if (errs.length) el.append(mk('div', 'muted', errs.join(' · ')));
  }
  const devOnPage = (q) => {
    const k = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(), want = k(q);
    if (!want) return '';
    for (const [src, f] of [['ads_games', 'dev'], ['ios_games', 'dev'], ['android_games', 'dev'], ['hits', 'publisher'], ['hits', 'developer'], ['rising', 'by'], ['roblox_games', 'creator']]) {
      const r = (DATA[src] || []).find((x) => x[f] && (k(x.name) === want || k(x.name).startsWith(want + ' ')));
      if (r) return r[f];
    }
    return '';
  };
  // show a saved lookup, or copy a prompt that makes one
  window.gsAdsLookup = (q, dev = '', btn = null) => {
    const el = document.getElementById('adres'); if (!el) return;
    const sec = document.querySelector('#ads details.sec'); if (sec && !sec.open) { sec.open = true; sec.dispatchEvent(new Event('toggle')); }
    // the developer: given, else from this page's tables (else the lookup finds it)
    dev = dev || devOnPage(q);
    const qi = document.getElementById('adq'), di = document.getElementById('addev'); if (qi) qi.value = q; if (di) di.value = dev;
    const r = savedAds(q);
    if (r) drawAdResult(el, r);
    else {
      const text = PROMPTS.ads(q, dev);
      copy(text, btn).then((ok) => toast(ok ? `Copied a prompt that looks up ${q}'s ads: paste it into Claude.` : 'Copy failed: the prompt is in the Ads section.'));
      const pre = mk('pre', 'prompt', text);
      el.replaceChildren(mk('p', 'sub', `No saved ad lookup for ${q} yet. The prompt below was copied: paste it into Claude, which runs the lookup and rebuilds this page.`), pre);
    }
    document.getElementById('ads')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const adBtn = (name, dev) => {
    const nm = adShort(name), has = !!savedAds(nm), b = mk('button', 'btn xs adbtn', has ? 'Ads ✓' : 'Ads'); b.type = 'button';
    b.title = has ? `Show the saved ad lookup for ${nm}` : `Copies a prompt that looks up ${nm}'s ads`;
    b.addEventListener('click', (e) => { e.preventDefault(); e.stopPropagation(); window.gsAdsLookup(nm, dev || '', b); });
    return b;
  };
  (() => {
    const form = document.getElementById('adform');
    form?.addEventListener('submit', (e) => { e.preventDefault(); const q = document.getElementById('adq').value.trim(); if (q) window.gsAdsLookup(q, document.getElementById('addev').value.trim(), form.querySelector('button')); });
    const chips = document.getElementById('adsaved');
    if (chips) {
      chips.replaceChildren();
      // every lookup ever made (ads/lookup.mjs keeps each in data/ads-search/history/), newest first
      const HIST = window.GS_ADS_HIST || [];
      if (HIST.length) chips.append(mk('span', 'muted', 'Earlier lookups: '));
      const rs = (v) => (v >= 1e6 ? (v / 1e6).toFixed(1) + 'M' : v >= 1e3 ? (v / 1e3).toFixed(v >= 1e4 ? 0 : 1) + 'k' : String(v));
      HIST.forEach((r) => {
        const when = new Date(r.at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
        const b = mk('button', 'btn xs', `${r.q} · ${when}`); b.type = 'button';
        b.title = [r.dev, r.meta ? `Meta ${r.meta.ads.length}` : '', r.meta?.reach?.total ? `reach ${rs(r.meta.reach.total)}` : '', r.google?.ads_max ? `Google ${r.google.ads_max}` : ''].filter(Boolean).join(' · ');
        b.addEventListener('click', () => drawAdResult(document.getElementById('adres'), { ...r, earlier: true }));
        chips.append(b);
      });
    }
    const el = document.getElementById('adres');
    if (el && ADLOOKUPS.length) drawAdResult(el, ADLOOKUPS[0]);
    const pk = document.getElementById('adpeek');
    if (pk) pk.textContent = [DATA.ads_games?.length && `${DATA.ads_games.length} top games`, DATA.ads_tiktok?.length && `${DATA.ads_tiktok.length} TikTok ads`, ADLOOKUPS.length && `${ADLOOKUPS.length} saved lookups`].filter(Boolean).join(' · ') || 'look up any game\'s ads';
  })();
  dash.draw('adGames', (el) => {
    const d = DATA.ads_games || [];
    el.replaceChildren();
    if (!d.length) { emptyRow(el, 11, 'Not collected in this run (run.mjs --only ads).'); return; }
    for (const r of sortH('adg', filter('adg', d))) {
      const tr = el.insertRow();
      const n = tr.insertCell(); n.append(link(r.url, r.name), adBtn(r.name, r.dev));
      n.append(mk('div', 'muted', [r.dev, r.ios_grossing && `iOS #${r.ios_grossing} grossing`, r.android_grossing && `Android #${r.android_grossing} grossing`, r.is_new === 'yes' && 'new'].filter(Boolean).join(' · ')));
      const c = (v, f) => { const td = tr.insertCell(); td.className = 'n'; td.textContent = v === '' || v == null ? '—' : f ? f(v) : v; return td; };
      const ma = c(r.meta_ads); if (safeUrl(r.meta_link)) ma.replaceChildren(link(r.meta_link, r.meta_ads === '' ? '—' : r.meta_ads));
      c(r.meta_oldest_days, (v) => `${v} days`); c(r.meta_new_30d);
      const rs = (v) => { const n = num(v); return n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e3 ? (n / 1e3).toFixed(n >= 1e4 ? 0 : 1) + 'k' : String(n); };
      const rc = c(r.meta_reach, (v) => (num(v) ? rs(v) : 'none'));
      if (num(r.meta_reach)) { rc.title = [`${r.meta_reach_ads} ads reached ${fmtInt(num(r.meta_reach))} people in the EU, UK and Brazil`, r.meta_women_pct !== '' && `${r.meta_women_pct}% women`, r.meta_ages && `mostly ${r.meta_ages.replace(' ', ' and ')}`, r.meta_countries && `top countries ${r.meta_countries.split(' ').join(', ')}`].filter(Boolean).join(' · '); if (r.meta_women_pct !== '' && r.meta_women_pct != null) rc.append(mk('div', 'muted', `${r.meta_women_pct}% women`)); }
      const tr2 = c(r.meta_top_reach, (v) => (num(v) ? rs(v) : '—')); if (num(r.meta_top_reach_day)) tr2.append(mk('div', 'muted', `${rs(r.meta_top_reach_day)}/day`));
      const ga = c(r.google_ads); if (safeUrl(r.google_link)) ga.replaceChildren(link(r.google_link, r.google_ads || '—'));
      c(r.google_video_pct, (v) => v + '%'); c(r.tiktok_top_ads === '0' ? '' : r.tiktok_top_ads);
      const cl = c(r.clones);
      if (r.clone_type) {
        cl.append(mk('div', 'muted cltype', `${r.clone_type}${r.clone_origin ? `, from ${r.clone_origin}` : ''}`));
        let top = []; try { top = JSON.parse(r.clones_json || '[]'); } catch {}
        cl.title = [r.clones !== '' && r.clones != null && `${r.clones} clones on the App Store: ${r.clones_big} with 10k+ ratings, ${r.clones_new} released in the last 12 months`, r.clones_steam !== '' && r.clones_steam != null && `${r.clones_steam} on Steam`,
          top.length && 'Biggest: ' + top.map((x) => `${x.n} (${fmtInt(x.r)} ${x.s === 'Steam' ? 'Steam reviews' : 'ratings'})`).join(', ')].filter(Boolean).join('\n');
      }
      const th = tr.insertCell(), box = mk('div', 'adthumbs');
      let sm = []; try { sm = JSON.parse(r.samples_json || '[]'); } catch {}
      for (const x of sm) { const src = imgSrc(x.img); if (!src || !safeUrl(x.link)) continue; const a = mk('a'); a.href = x.link; a.target = '_blank'; a.rel = 'noopener'; a.title = `${x.reach ? `${fmtInt(x.reach)} reached · ` : ''}${fmtDays(x.days)}: ${x.text}`; const im = mk('img'); im.src = src; im.alt = ''; im.loading = 'lazy'; a.append(im); box.append(a); }
      th.append(box);
    }
  });
  DRAWS.adg = ['adGames'];
  const ttRows = () => {
    const d = DATA.ads_tiktok || [];
    for (const [id, f] of [['ttc', (r) => String(r.seen_in || '').split(' ')], ['tto', (r) => [r.objective]]]) {
      const sel = document.getElementById(id);
      if (sel && sel.options.length < 2) for (const v of [...new Set(d.flatMap(f).filter(Boolean))].sort()) sel.append(new Option(v, v));
    }
    const v = (id) => document.getElementById(id)?.value || '', q = v('ttq').trim().toLowerCase(), c = v('ttc'), o = v('tto'), k = v('tts') || 'likes';
    const nv = (x) => (x === '' || x == null ? -Infinity : num(x));
    return d.filter((r) => (!c || String(r.seen_in).split(' ').includes(c)) && (!o || r.objective === o) && (!q || `${r.brand} ${r.title} ${r.game}`.toLowerCase().includes(q)))
      .sort((a, b) => nv(b[k]) - nv(a[k]));
  };
  for (const id of ['ttq', 'ttc', 'tto', 'tts']) document.getElementById(id)?.addEventListener(id === 'ttq' ? 'input' : 'change', () => { dash.draw('adsTT'); dash.draw('ttCount'); });
  dash.draw('ttCount', (el) => { const r = ttRows(); el.textContent = r.length ? `${fmtInt(r.length)} ads${r.length > 60 ? ', first 60 shown' : ''}` : ''; });
  dash.draw('adsTT', (el) => {
    const rows = ttRows();
    el.replaceChildren();
    if (!(DATA.ads_tiktok || []).length) { el.append(mk('p', 'muted', 'Not collected in this run. TikTok needs the optional headless browser (see the skill).')); return; }
    if (!rows.length) { el.append(mk('p', 'muted', 'No ads match.')); return; }
    for (const r of rows.slice(0, 60)) el.append(ttTile(r));
  });

  // ---------- hover card on every other link: built from what the page already has (no server): the link's row
  // (its other cells or text), a picture in that row, the site, and for a game's page its ads
  const SITES = [[/apps\.apple\.com/, 'App Store'], [/play\.google\.com/, 'Google Play'], [/steampowered\.com/, 'Steam'], [/roblox\.com/, 'Roblox'], [/crazygames/, 'CrazyGames'], [/poki\.com/, 'Poki'], [/y8\.com/, 'Y8'],
    [/playgama/, 'Playgama'], [/playdrop/, 'PlayDrop'], [/facebook\.com\/ads/, 'Meta Ad Library'], [/adstransparency\.google/, 'Google Ads Transparency'], [/tiktok\.com/, 'TikTok'], [/rowatcher/, 'RoWatcher']];
  const clip = (t, n = 70) => (t.length > n ? t.slice(0, n - 1) + '…' : t);
  function cardFor(a) {
    const url = a.href, name = a.textContent.replace(/\s*↗\s*$/, '').trim();
    let host = ''; try { host = new URL(url).hostname.replace(/^www\./, ''); } catch {}
    const site = (SITES.find(([re]) => re.test(url)) || [, host])[1];
    const row = a.closest('tr, li, .adtile, .ref, .way, .wsite');
    let detail = [];
    if (row?.tagName === 'TR') detail = [...row.cells].filter((c) => !c.contains(a)).map((c) => c.innerText.replace(/\s+/g, ' ').trim()).filter((t) => t && t !== '—').slice(0, 4).map((t) => clip(t));
    else if (row) { const t = row.innerText.replace(name, '').replace(/↗/g, '').replace(/\s+/g, ' ').replace(/^[\s·:,-]+/, '').trim(); if (t) detail = [clip(t, 160)]; }
    const im = row?.querySelector('img'), td = a.closest('td');
    return { name, url, platform: site, src: im?.getAttribute('src') || '', detail, blurb: td?.title || '', adName: name, dev: td?.querySelector('.muted')?.textContent.split(' · ')[0] || '' };
  }
  let pvTimer = 0;
  document.addEventListener('mouseover', (e) => {
    const a = e.target.closest?.('a[href^="http"]');
    if (!a || a.classList.contains('gm') || a.closest('.gcard, .admedia, .adthumbs, .shots, .daynav, .daily')) return;
    clearTimeout(pvTimer);
    pvTimer = setTimeout(() => { if (a.matches(':hover')) showCard(a, cardFor(a)); }, 350);
  });
  document.addEventListener('mouseout', (e) => { const a = e.target.closest?.('a[href^="http"]'); if (a && !a.classList.contains('gm') && !a.contains(e.relatedTarget)) { clearTimeout(pvTimer); hideCard(); } });

  // ---------- new and already big
  const riRows = () => filter('rising', DATA.rising || []);
  dash.draw('rcount', (el) => { el.textContent = countText(riRows(), 1e9); });
  dash.draw('risingTable', (el) => {
    const rows = sortH('rising', riRows());
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 8, 'No games match.'); return; }
    for (const r of rows) {
      const tr = el.insertRow();
      const n = tr.insertCell(); n.append(link(r.url, r.name)); if (r.by) n.append(mk('div', 'muted', r.by));
      tr.insertCell().textContent = r.platform;
      const g = tr.insertCell(); g.append(mk('div', '', r.genre), mk('div', 'muted', r.group));
      tr.insertCell().textContent = r.released;
      const m = tr.insertCell(); m.className = 'n'; m.append(mk('div', '', short(num(r.metric))), mk('div', 'muted', r.metric_label));
      const pd = tr.insertCell(); pd.className = 'n'; pd.textContent = r.per_day !== '' ? short(num(r.per_day)) : '—';
      const gr = tr.insertCell(); gr.className = 'n'; gr.textContent = pctTxt(r.growth_30d_pct); if (Number.isFinite(num(r.growth_30d_pct))) gr.classList.add(num(r.growth_30d_pct) >= 0 ? 'up' : 'down');
      tr.insertCell().textContent = r.multiplayer || '—';
    }
  });

  // ---------- web portals
  dash.draw('webNew', (el) => {
    const d = DATA.web || [];
    el.replaceChildren();
    const sites = [...new Set(d.filter((r) => r.is_new === 'yes' && r.plays !== '').map((r) => r.site))];
    if (!sites.length) { el.append(mk('p', 'muted', 'No new games with play counts in this run.')); return; }
    for (const s of sites) {
      const box = mk('div', 'card wsite'); box.append(mk('div', 'wh', s));
      const ol = mk('ol');
      d.filter((x) => x.site === s && x.is_new === 'yes' && x.plays !== '').sort((a, b) => num(b.plays) - num(a.plays)).slice(0, 8).forEach((r) => {
        const li = mk('li'); li.append(link(r.url, r.name), mk('span', 'muted', ` · ${short(num(r.plays))} plays · ${r.genre}${r.multiplayer === 'yes' ? ' · MP' : ''}`)); ol.append(li);
      });
      box.append(ol); el.append(box);
    }
  });
  const rate = (r) => { const m = String(r.rating).match(/^([\d.]+)(\/10|\/5|%)/); return !m ? -1 : m[2] === '%' ? num(m[1]) / 10 : m[2] === '/5' ? num(m[1]) * 2 : num(m[1]); };
  const webRows = () => {
    const s = document.getElementById('wsort')?.value || 'plays';
    const rows = filter('web', DATA.web || []).filter((r) => !document.getElementById('wnew')?.checked || r.is_new === 'yes');
    return rows.sort(s === 'rating' ? (a, b) => rate(b) - rate(a) : s === 'likes' ? (a, b) => (num(b.likes) || 0) - (num(a.likes) || 0) : (a, b) => (num(b.plays) || -1) - (num(a.plays) || -1) || num(a.site_rank) - num(b.site_rank));
  };
  document.getElementById('wnew')?.addEventListener('change', () => redraw('web'));
  dash.draw('wcount', (el) => { el.textContent = countText(webRows(), 200); });
  dash.draw('webTable', (el) => {
    const rows = sortH('web', webRows());
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 7, 'No games match.'); return; }
    for (const r of rows.slice(0, 200)) {
      const tr = el.insertRow();
      const n = tr.insertCell(); n.append(link(r.url, r.name)); if (r.is_new === 'yes') n.append(mk('span', 'muted', ' · new'));
      tr.insertCell().textContent = r.site;
      const g = tr.insertCell(); g.append(mk('div', '', r.genre), mk('div', 'muted', r.group));
      const p = tr.insertCell(); p.className = 'n'; p.textContent = r.plays !== '' ? short(num(r.plays)) : r.site_rank ? `#${r.site_rank} on site` : '—';
      const ra = tr.insertCell(); ra.className = 'n'; ra.textContent = r.rating || '—';
      const l = tr.insertCell(); l.className = 'n'; l.textContent = r.likes !== '' ? short(num(r.likes)) : '—';
      tr.insertCell().textContent = r.multiplayer || '—';
    }
  });

  // ---------- YouTube Playables: genres, studios and every game
  const ytpN = (v) => { const n = num(v); if (!Number.isFinite(n)) return '—'; const f = (x, u) => (x >= 100 ? Math.round(x) : +x.toFixed(1)) + u; return n >= 1e9 ? (n / 1e9).toFixed(2) + 'B' : n >= 1e6 ? f(n / 1e6, 'M') : n >= 1e3 ? f(n / 1e3, 'K') : String(n); };
  const samePub = (a, b) => { const k = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8); return !b || k(a) === k(b); };
  const ytpTop = (r) => { const box = mk('div', 'muted'); let t = []; try { t = JSON.parse(r.top_json || '[]'); } catch {} t.slice(0, 3).forEach((g, i) => { if (i) box.append(' · '); box.append(link(g.url, g.name), ` ${ytpN(g.plays)}`); }); return box; };
  const ytpCell = (tr) => (v, f) => { const td = tr.insertCell(); td.className = 'n'; td.textContent = v === '' || v == null ? '—' : f ? f(v) : v; return td; };
  dash.draw('ytpHead', (el) => {
    const d = DATA.ytp_games || [];
    const plays = d.reduce((a, r) => a + (num(r.plays) || 0), 0), fresh = d.filter((r) => r.is_new === 'yes');
    el.textContent = d.length ? `${fmtInt(d.length)} games, ${ytpN(plays)} plays since launch; ${fresh.length} published in the last 30 days, with ${ytpN(fresh.reduce((a, r) => a + (num(r.plays) || 0), 0))} plays.` : '';
  });
  dash.draw('ytpGenres', (el) => {
    el.replaceChildren();
    for (const r of sortH('ytpg', DATA.ytp_genres || [])) {
      const tr = el.insertRow(), c = ytpCell(tr);
      const g = tr.insertCell(); g.append(mk('div', '', r.genre), mk('div', 'muted', r.group));
      c(r.games); c(r.plays, ytpN); c(r.share_pct, (v) => v + '%'); c(r.median_plays, ytpN); c(r.new_90d); c(r.new_share_pct, (v) => v + '%'); c(r.recent_per_day, ytpN);
      tr.insertCell().append(ytpTop(r));
    }
  });
  dash.draw('ytpStudios', (el) => {
    el.replaceChildren();
    for (const r of sortH('ytps', DATA.ytp_studios || []).slice(0, 30)) {
      const tr = el.insertRow(), c = ytpCell(tr);
      c(r.rank); tr.insertCell().textContent = r.studio; c(r.games); c(r.plays, ytpN); c(r.median_plays, ytpN); c(r.new_90d);
      tr.insertCell().textContent = r.genres;
      tr.insertCell().append(ytpTop(r));
    }
  });
  const ytpRows = () => filter('ytp', DATA.ytp_games || []);
  dash.draw('ytpcount', (el) => { el.textContent = countText(ytpRows(), 200); });
  dash.draw('ytpTable', (el) => {
    const rows = sortH('ytp', ytpRows());
    el.replaceChildren();
    if (!rows.length) { emptyRow(el, 8, 'No games match.'); return; }
    for (const r of rows.slice(0, 200)) {
      const tr = el.insertRow(), c = ytpCell(tr);
      c(r.rank);
      const n = tr.insertCell(); n.append(link(r.url, r.name)); if (r.is_new === 'yes') n.append(mk('span', 'muted', ' · new')); if (r.desc) n.title = r.desc;
      const g = tr.insertCell(); g.append(mk('div', '', r.genre), mk('div', 'muted', r.group));
      const s = tr.insertCell(); s.textContent = r.studio || r.dev || '—'; if (!samePub(r.studio || r.dev, r.publisher)) s.append(mk('div', 'muted', `published by ${r.publisher}`));
      c(r.published); c(r.plays, ytpN); c(r.per_day, ytpN);
      const rc = c(r.recent_per_day, ytpN); if (r.recent_days) rc.title = `over the last ${r.recent_days} days`;
    }
  });
  DRAWS.ytpg = ['ytpGenres']; DRAWS.ytps = ['ytpStudios']; DRAWS.ytp = ['ytpTable', 'ytpcount'];

  // ---------- what was read
  dash.draw('sources', (el) => {
    el.replaceChildren();
    for (const p of DATA.platforms || []) {
      const tr = el.insertRow();
      tr.insertCell().textContent = p.platform;
      const g = tr.insertCell(); g.className = 'n'; g.textContent = fmtInt(num(p.games));
      tr.insertCell().textContent = p.metric;
      tr.insertCell().textContent = p.source;
      tr.insertCell().textContent = (p.at || '').slice(0, 10);
    }
  });

  // history.js narrows window.GS_DATA to a sub-report's slice, then calls this
  window.gsRedrawAll = () => Object.keys(dash.fns).forEach((n) => dash.draw(n));
  window.gsRedrawAll();
})();
