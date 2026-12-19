// Runs, comparisons and sub-reports. build.mjs embeds window.GS_RUNS (every run's headline numbers, and slim
// copies of recent earlier runs), window.GS_REPORTS (write-ups in reports/) and window.GS_GROUPS (shared/groups.mjs).
// A sub-report narrows window.GS_DATA to one kind of game, Steam tag or search word, and app.js redraws.
// State lives in the address (#f=group:Shooter&vs=2026-12-01), so a view can be bookmarked.
(function () {
  const G = window.GS_GROUPS, RUNS = window.GS_RUNS || [], META = window.GS_META || {}, DATA = window.GS_DATA;
  if (!G || !DATA) return;
  const $ = (s) => document.querySelector(s);
  const mk = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const safe = (u) => (/^https?:\/\//.test(u || '') ? u : null);
  const link = (url, text) => { const u = safe(url); if (!u) return mk('span', '', text); const a = mk('a', '', text); a.href = u; a.target = '_blank'; a.rel = 'noopener'; return a; };
  const n = (v) => (v === '' || v == null ? NaN : Number(v));
  const int = d3.format(',');
  const short = (v) => (!Number.isFinite(v) ? '—' : Math.abs(v) >= 1e9 ? d3.format('.3~s')(v).replace('G', 'B') : Math.abs(v) >= 1e4 ? d3.format('.3~s')(v) : int(Math.round(v)));
  const money = (v) => (!Number.isFinite(v) ? '—' : '$' + short(v));
  const pct = (v) => (Number.isFinite(v) ? d3.format('.1f')(v) + '%' : '—');
  const label = (r) => { if (!r) return ''; const t = Date.parse(r.at); return (Number.isFinite(t) ? d3.timeFormat('%b %-d, %Y')(new Date(t)) : r.id) + (r.mode ? ` (${r.mode})` : ''); };
  const store = { get: (k, d) => { try { return JSON.parse(localStorage.getItem('gs:' + k)) ?? d; } catch { return d; } }, set: (k, v) => { try { localStorage.setItem('gs:' + k, JSON.stringify(v)); } catch {} } };
  const dirNote = META.dir ? ` The Game Scout workspace is the folder named "${META.dir}".` : '';

  const RAW = Object.fromEntries(Object.entries(DATA).map(([k, v]) => [k, v]));
  const cur = RUNS.find((r) => r.current) || { id: META.run, at: META.built };
  const earlier = RUNS.filter((r) => !r.current && r.tables);
  const hash = new URLSearchParams(location.hash.slice(1));
  let focus = G.parseFocus(hash.get('f'));
  let vs = hash.has('vs') ? hash.get('vs') : earlier[0]?.id || '';
  if (vs && !earlier.some((r) => r.id === vs)) vs = earlier[0]?.id || '';
  const old = () => (earlier.find((r) => r.id === vs) || {}).tables || {};
  const narrowed = (t) => Object.fromEntries(G.SOURCES.map((s) => [s, t[s] ? G.filterRows(s, t[s], focus) : null]));
  const syncHash = () => {
    const q = new URLSearchParams();
    if (focus) q.set('f', G.focusKey(focus));
    if (vs !== (earlier[0]?.id || '')) q.set('vs', vs);
    history.replaceState(null, '', q.toString() ? '#' + q : location.pathname + location.search);
  };

  // ---- the slice into the page
  function publish() {
    for (const s of G.SOURCES) if (RAW[s] && s !== 'summary') DATA[s] = G.filterRows(s, RAW[s], focus);
    document.querySelectorAll('select[data-draw="opts"]').forEach((el) => el.replaceChildren());
    document.querySelectorAll('section.tiles').forEach((e) => { e.hidden = !!focus || !(RAW.summary || []).length; });
    window.gsRedrawAll?.();
    drawReport(); drawChanges(); drawTrend(); drawSaved();
  }

  // ---- day bar: each run's own page sits in history/<run id>/game-scout.html; step between them
  (function dayNav() {
    const nav = $('#daynav'); if (!nav) return;
    const pages = (META.pages || []).slice().sort();   // run ids sort by date
    const i = pages.indexOf(cur.id), olderId = pages[i - 1], newerId = pages[i + 1];
    const href = (id) => (META.where === 'history' ? `../${id}/game-scout.html` : `../history/${id}/game-scout.html`);
    const runOf = (id) => RUNS.find((r) => r.id === id) || { id };
    const day = (r) => { const t = Date.parse(r.at); return Number.isFinite(t) ? d3.timeFormat('%b %-d')(new Date(t)) : r.id; };
    const a = (id, text, title) => { const e = mk('a', 'btn', text); e.title = title; if (id) e.href = href(id); else { e.setAttribute('aria-disabled', 'true'); e.style.opacity = '.5'; e.style.pointerEvents = 'none'; } return e; };
    const t = Date.parse(cur.at);
    nav.append(a(olderId, olderId ? '← ' + day(runOf(olderId)) : '← no earlier run', 'The run before this one'),
      mk('strong', 'dayname', Number.isFinite(t) ? d3.timeFormat('%A, %b %-d, %Y · %-I:%M %p')(new Date(t)) : cur.id),
      a(newerId, newerId ? day(runOf(newerId)) + ' →' : 'newest run', 'The run after this one'));
    if (META.where === 'history') { const l = mk('a', 'btn', 'Latest ⇥'); l.href = '../../out/game-scout.html'; l.title = 'The newest run'; nav.append(l); }
  })();
  // the compared run's tables, for the shortlist's "holds since" check
  const setPrev = () => { const r = earlier.find((x) => x.id === vs); window.gsPrev = r ? { run: r.id, label: label(r), tables: r.tables } : null; };
  setPrev(); window.dash?.draw('ideas'); window.dash?.draw('roblox_ideas'); window.dash?.draw('mobile_ideas');

  // ---- run bar
  $('#runName').textContent = label(cur);
  const vsSel = $('#vsSel');
  vsSel.replaceChildren(new Option('nothing', ''), ...earlier.map((r) => new Option(label(r), r.id)));
  vsSel.value = vs;
  vsSel.addEventListener('change', () => { vs = vsSel.value; setPrev(); syncHash(); drawReport(); drawChanges(); window.dash?.draw('ideas'); window.dash?.draw('roblox_ideas'); window.dash?.draw('mobile_ideas'); });
  const older = RUNS.filter((r) => !r.current && !r.tables).length;
  if (older) $('#refreshNote').textContent = `${older} older run${older > 1 ? 's' : ''} only in the table below (rebuild with --history to compare further back)`;
  async function copy(text, onFail) {
    try { await navigator.clipboard.writeText(text); return true; } catch {
      const ta = mk('textarea'); ta.value = text; document.body.append(ta); ta.select();
      let ok = false; try { ok = document.execCommand('copy'); } catch {} ta.remove();
      if (!ok) onFail();
      return ok;
    }
  }
  $('#refreshBtn').addEventListener('click', async () => {
    const text = `Use the game-scout skill to refresh my Game Scout data.${dirNote} Do a ${cur.mode || 'quick'} run like last time, keep the shortlist ideas I picked or iterated on, rebuild the dashboard, and lead with what changed since run ${cur.id}.`;
    const pre = $('#refreshPrompt');
    const ok = await copy(text, () => { pre.hidden = false; pre.textContent = text; });
    const b = $('#refreshBtn'), t = b.textContent;
    b.textContent = ok ? 'Copied: paste it into Claude' : 'Copy the text below';
    setTimeout(() => { b.textContent = t; }, 2500);
  });
  document.querySelectorAll('.theme button').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.theme === window.gsTheme()));
    b.addEventListener('click', () => { window.gsTheme(b.dataset.theme); document.querySelectorAll('.theme button').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); });
  });

  // ---- sub-reports
  function fillFocusList() {
    const kind = $('#focusKind').value;
    const vals = kind === 'group' ? G.GROUPS : kind === 'tag' ? (RAW.tags || []).slice().sort((a, b) => n(b.releases) - n(a.releases)).map((r) => r.tag) : [];
    $('#focusList').replaceChildren(...vals.map((v) => new Option(v)));
    $('#focusValue').placeholder = kind === 'word' ? 'Any word, e.g. zombie, fishing, obby' : kind === 'group' ? 'Pick a kind of game' : 'Pick or type a Steam tag';
  }
  $('#focusKind').addEventListener('change', () => { $('#focusValue').value = ''; fillFocusList(); });
  const go = () => {
    const kind = $('#focusKind').value, value = $('#focusValue').value.trim();
    if (!value) return;
    if (kind === 'group' && !G.GROUPS.includes(value)) { $('#focusValue').setCustomValidity('Pick one of the kinds in the list'); $('#focusValue').reportValidity(); return; }
    setFocus({ kind, value });
  };
  $('#focusValue').addEventListener('input', (e) => e.target.setCustomValidity(''));
  $('#focusGo').addEventListener('click', go);
  $('#focusValue').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); go(); } });
  function setFocus(f) {
    focus = f;
    if (f) { $('#focusKind').value = f.kind; fillFocusList(); $('#focusValue').value = f.value; }
    syncHash(); publish();
    if (f) $('#report').scrollIntoView({ block: 'start' });
  }
  $('#repClear').addEventListener('click', () => { $('#focusValue').value = ''; setFocus(null); });
  function drawSaved() {
    const reports = store.get('reports', []), box = $('#savedReports');
    box.replaceChildren();
    if (reports.length) box.append(mk('span', 'muted', 'Saved:'));
    for (const r of reports) {
      const chip = mk('span', 'rchip' + (focus && r.focus === G.focusKey(focus) ? ' on' : ''));
      const b = mk('button', '', r.title); b.type = 'button';
      b.addEventListener('click', () => setFocus(G.parseFocus(r.focus)));
      const x = mk('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', 'Remove ' + r.title);
      x.addEventListener('click', () => { store.set('reports', store.get('reports', []).filter((y) => y.focus !== r.focus)); drawSaved(); });
      chip.append(b, x); box.append(chip);
    }
    const saved = focus && reports.some((r) => r.focus === G.focusKey(focus));
    $('#repSave').textContent = saved ? 'Saved' : 'Save report';
    $('#repSave').disabled = !!saved;
  }
  $('#repSave').addEventListener('click', () => {
    if (!focus) return;
    store.set('reports', [{ focus: G.focusKey(focus), title: focus.value }, ...store.get('reports', []).filter((r) => r.focus !== G.focusKey(focus))]);
    drawSaved();
  });
  $('#repWrite').addEventListener('click', async () => {
    const f = G.focusKey(focus);
    const slug = focus.value.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'report';
    const text = `Use the game-scout skill to write a sub-report on ${G.FOCUS_KINDS[focus.kind].toLowerCase()} "${focus.value}" (focus ${f}).${dirNote} Use run ${cur.id}${vs ? ` and compare it with run ${vs}` : ''} (history/<run>/ in the workspace). Save it as reports/${cur.id}-${slug}.md, starting with "# ${focus.value}: <one-line finding>" and the line "focus: ${f}", then rebuild the dashboard so the page links it.`;
    const pre = $('#repPrompt');
    const ok = await copy(text, () => { pre.hidden = false; pre.textContent = text; });
    $('#repCopied').hidden = !ok;
  });

  function delta(v, o, points, tag = 'div') {
    const d = v - o;
    const e = mk(tag, 'delta ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'muted'));
    e.textContent = d === 0 ? 'no change' : points ? `${d > 0 ? '+' : ''}${d3.format('.1f')(d)} pts` : `${d > 0 ? '+' : ''}${o ? d3.format('.0%')(d / o) : short(d)}`;
    if (tag === 'div') e.textContent += ` vs ${label(earlier.find((r) => r.id === vs))}`;
    return e;
  }
  function drawReport() {
    $('#report').hidden = !focus;
    if (!focus) return;
    $('#repKind').textContent = `Sub-report · ${G.FOCUS_KINDS[focus.kind]}`;
    $('#repTitle').textContent = focus.value;
    $('#repCopied').hidden = true; $('#repPrompt').hidden = true;
    const a = G.totals(RAW, focus), b = vs ? G.totals(old(), focus) : null, all = G.totals(RAW, null);
    const tiles = $('#repTiles');
    tiles.replaceChildren();
    const tile = (lab, v, ov, fmt, sub) => {
      const t = mk('div', 'card tile');
      t.append(mk('div', 'k', lab), mk('div', 'v', fmt(v)));
      if (b && Number.isFinite(ov) && Number.isFinite(v)) t.append(delta(v, ov, fmt === pct));
      if (sub) t.append(mk('div', 'k', sub));
      tiles.append(t);
    };
    if (focus.kind === 'tag' && a.steam_releases != null) {
      tile('Steam releases with this tag', a.steam_releases, b?.steam_releases, int);
      tile('Breakout rate', a.steam_rate, b?.steam_rate, pct, `all games: ${pct(all.steam_rate)}`);
    }
    if ((RAW.hits || []).length) {
      tile('Steam breakouts', a.steam_hits, b?.steam_hits, int, `${pct(100 * a.steam_hits / all.steam_hits)} of all breakouts`);
      tile("Breakouts' revenue (est.)", a.steam_revenue, b?.steam_revenue, money);
    }
    if ((RAW.roblox_games || []).length) tile('Roblox players now, games on the lists', a.roblox_players, b?.roblox_players, short, `${int(a.roblox_games)} games · ${pct(100 * a.roblox_players / all.roblox_players)} of list players`);
    if ((RAW.web || []).length) tile('Web games on the sites', a.web_games, b?.web_games, int, `${short(a.web_plays)} plays`);
    tile('New games already big', a.rising, b?.rising, int);
    tile('Shortlist ideas', a.ideas, b?.ideas, int);
    if (focus.kind === 'group') {
      const t = mk('div', 'card tile wide'), ul = mk('div', 'shares');
      t.append(mk('div', 'k', "Share of each platform's players"));
      for (const r of (RAW.genres || []).filter((x) => x.group === focus.value).sort((x, y) => n(y.share_pct) - n(x.share_pct))) {
        const s = mk('span', '', `${r.platform} ${pct(n(r.share_pct))}`);
        const o = (old().genres || []).find((x) => x.group === r.group && x.platform === r.platform);
        if (o) s.append(' ', delta(n(r.share_pct), n(o.share_pct), true, 'span'));
        ul.append(s);
      }
      t.append(ul); tiles.append(t);
    }
    const box = $('#repWriteups'); box.replaceChildren();
    const w = (window.GS_REPORTS || []).filter((x) => x.focus === G.focusKey(focus));
    if (w.length) {
      box.append(mk('div', 'k', 'Write-ups (in the reports folder)'));
      const ul = mk('ul');
      for (const x of w) { const li = mk('li'); const aa = mk('a', '', x.title); aa.href = '../reports/' + encodeURIComponent(x.file); aa.target = '_blank'; li.append(aa); ul.append(li); }
      box.append(ul);
    }
  }

  // ---- what changed between this run and the compared one (on the slice when one is set)
  function drawChanges() {
    const body = $('#chgBody');
    body.replaceChildren();
    const vr = earlier.find((r) => r.id === vs);
    $('#chgPeek').textContent = vr ? `${label(cur)} against ${label(vr)}` : '';
    if (!vr) { $('#chgSub').textContent = RUNS.length < 2 ? 'One run so far. Changes show here after the next run.' : 'Pick a run to compare with at the top.'; return; }
    $('#chgSub').textContent = `${focus ? `Only ${focus.value}. ` : ''}The biggest moves from ${label(vr)} to ${label(cur)}.${vr.mode && cur.mode && vr.mode !== cur.mode ? ' One run is quick and the other full, so Steam reads a different window: compare Steam numbers with care.' : ''}`;
    const A = narrowed(RAW), B = narrowed(old());
    const block = (title, items, empty = 'No change.') => {
      const c = mk('div', 'card chgc'); c.append(mk('div', 'wh', title));
      if (!items.length) c.append(mk('div', 'muted', empty));
      else { const ol = mk('ol'); for (const parts of items) { const li = mk('li'); li.append(...parts); ol.append(li); } c.append(ol); }
      body.append(c);
    };
    const sign = (d, f) => mk('span', d > 0 ? 'up' : d < 0 ? 'down' : 'muted', `${d > 0 ? '+' : ''}${f(d)}`);
    const key = (rows, k) => new Map((rows || []).map((r) => [r[k], r]));
    const pts = (v) => d3.format('.1f')(v) + ' pts';
    const a = G.totals(RAW, focus), b = G.totals(old(), focus);
    block('Headline numbers', [['Steam releases', 'steam_releases', int], ['Steam breakouts', 'steam_hits', int], ['Breakout rate', 'steam_rate', pct],
      ['Roblox players now (lists)', 'roblox_players', short], ['Web games read', 'web_games', int], ['New games already big', 'rising', int]]
      .filter(([, k]) => a[k] != null && b[k] != null && Number.isFinite(a[k]) && Number.isFinite(b[k]))
      .map(([l, k, f]) => [mk('span', '', `${l}: ${f(b[k])} → ${f(a[k])} `), sign(a[k] - b[k], k === 'steam_rate' ? pts : f)]));
    const oh = key(B.hits, 'appid');
    if (A.hits) block('New Steam breakouts', A.hits.filter((r) => !oh.has(r.appid)).sort((x, y) => n(y.reviews) - n(x.reviews)).slice(0, 10)
      .map((r) => [link(r.url, r.name), mk('span', 'muted', ` · ${int(n(r.reviews))} reviews · ${String(r.tags).split(' · ').slice(0, 2).join(', ')}`)]), 'None.');
    const ot = key(B.tags, 'tag');
    if (A.tags) block('Steam tags: biggest breakout-rate moves', A.tags.map((r) => ({ r, o: ot.get(r.tag) })).filter(({ r, o }) => o && n(r.releases) >= 100 && n(o.releases) >= 100)
      .map((x) => ({ ...x, d: n(x.r.hit_rate_pct) - n(x.o.hit_rate_pct) })).filter((x) => x.d).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 8)
      .map(({ r, o, d }) => [mk('span', '', `${r.tag}: ${pct(n(o.hit_rate_pct))} → ${pct(n(r.hit_rate_pct))} `), sign(d, pts)]));
    const os = key(B.roblox_styles, 'style');
    if (A.roblox_styles) block('Roblox kinds of game: share of players', A.roblox_styles.map((r) => ({ r, d: n(r.share_pct) - n(os.get(r.style)?.share_pct ?? NaN) }))
      .filter((x) => Number.isFinite(x.d) && x.d).sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, 8)
      .map(({ r, d }) => [mk('span', '', `${r.style}: ${pct(n(r.share_pct))} `), sign(d, pts)]));
    const og = key(B.roblox_games, 'url');
    if (A.roblox_games) block('Roblox games: biggest player gains', A.roblox_games.map((r) => ({ r, o: og.get(r.url) })).map((x) => ({ ...x, d: n(x.r.players_now) - (x.o ? n(x.o.players_now) : 0) }))
      .filter((x) => x.d > 0).sort((x, y) => y.d - x.d).slice(0, 10)
      .map(({ r, o, d }) => [link(r.url, r.name), mk('span', 'muted', ` · ${short(n(r.players_now))} now${o ? '' : ' · new to the lists'} `), sign(d, short)]), 'None.');
    const or = key(B.rising, 'url');
    if (A.rising) block('New games already big: new to the list', A.rising.filter((r) => !or.has(r.url)).sort((x, y) => n(y.per_day) - n(x.per_day)).slice(0, 10)
      .map((r) => [link(r.url, r.name), mk('span', 'muted', ` · ${r.platform} · ${r.group}`)]), 'None.');
    const ow = key(B.web, 'url');
    if (A.web) block('Web games new to the lists', A.web.filter((r) => !ow.has(r.url)).sort((x, y) => (n(y.plays) || 0) - (n(x.plays) || 0)).slice(0, 10)
      .map((r) => [link(r.url, r.name), mk('span', 'muted', ` · ${r.site}${r.plays ? ` · ${short(n(r.plays))} plays` : ''} · ${r.group}`)]), 'None.');
    for (const [t, title] of [['ideas', 'Shortlist'], ['roblox_ideas', 'Roblox shortlist'], ['mobile_ideas', 'Mobile shortlist']]) {
      if (t !== 'ideas' && !A[t] && !B[t]) continue;
      const oi = key(B[t], 'id'), ni = key(A[t], 'id');
      block(title, [...(A[t] || []).filter((r) => !oi.has(r.id)).map((r) => [mk('span', 'up', 'Added: '), mk('span', '', r.idea)]),
        ...(B[t] || []).filter((r) => !ni.has(r.id)).map((r) => [mk('span', 'down', 'Dropped: '), mk('span', '', r.idea)])]);
    }
  }

  // ---- every run's numbers (the slice's when one is set; older runs without embedded data show overall only)
  function drawTrend() {
    $('#trendTitle').textContent = focus ? `${focus.value}: numbers by run` : 'Headline numbers by run';
    const tb = $('#trend tbody');
    tb.replaceChildren();
    for (const r of RUNS) {
      const t = !focus ? r.totals : r.current ? G.totals(RAW, focus) : r.tables ? G.totals(r.tables, focus) : null;
      if (!t) continue;
      const tr = tb.insertRow();
      if (r.current) tr.className = 'cur';
      tr.insertCell().textContent = label(r);
      for (const [k, f] of [['steam_releases', int], ['steam_hits', int], ['steam_rate', pct], ['steam_revenue', money], ['roblox_games', int], ['roblox_players', short], ['web_games', int], ['web_plays', short], ['rising', int], ['ideas', int]]) {
        const td = tr.insertCell(); td.className = 'n'; td.textContent = t[k] == null ? '—' : f(t[k]);
      }
    }
  }

  if (focus) { $('#focusKind').value = focus.kind; }
  fillFocusList();
  if (focus) $('#focusValue').value = focus.value;
  publish();
})();
