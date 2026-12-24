// Screens. Data comes from a store (Firebase, or the demo's stand-in); all scoring comes from engine.js.
import * as E from './engine.js';
import * as SN from './season.js';
import { HISTORY } from './history2026.js';
import { TOUR } from './tour.js';

const S = { tab: 'week', sub: 'league', events: [], players: [], evId: null, boards: {}, picks: {}, moves: [], submitted: new Set(), draft: null, open: null, sheet: null, q: '', live: true, view: 'load' };
let store, FBX, NATIVE, api, now = () => Date.now();
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const btn = (act, label, data = {}, cls = '', dis = false) => `<button class="${cls}" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')} ${dis ? 'disabled' : ''}>${label}</button>`;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;
const ord = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th');
const when = (t) => (t ? new Date(t).toLocaleString([], { weekday: 'short', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'time not posted yet');
const left = (t) => { let m = Math.max(0, Math.round((t - now()) / 6e4)); const d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); m %= 60; return d ? `${d}d ${h}h` : h ? `${h}h ${m}m` : `${m}m`; };
const posText = (g) => (!g ? 'Out' : g.out ? g.out : g.pos ? (g.tie ? 'T' : '') + g.pos : '–');
const thru = (g, b) => (!g || g.out ? '' : b.state === 'post' ? '' : g.thru >= 18 ? 'F' : g.thru > 0 ? `thru ${g.thru}` : g.tee ? new Date(g.tee).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '');
function toast(m) { document.querySelectorAll('.toast').forEach((t) => t.remove()); const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.textContent = m; document.body.append(t); setTimeout(() => t.remove(), 3500); }
const fail = (e) => toast(/permission/i.test((e && e.code) || (e && e.message)) ? 'Not allowed right now. The window may have just closed.' : (e && e.message) || 'Something went wrong. Try again.');

// ---------- What's going on right now ----------
const season = () => SN.inSeason(S.events);
const ev = () => S.events.find((e) => e.id === S.evId);
const board = (id = S.evId) => S.boards[id] || null;
const myId = () => (S.me && S.me.playerId) || null;
const active = () => S.players.filter((p) => p.active !== false);
const nameOf = (pid) => (S.players.find((p) => p.id === pid) || {}).name || pid;
const revealed = (e) => !!(e && e.firstTee && now() >= e.firstTee);
const seesAll = (e) => revealed(e) || (!!e && e.lastPlace && e.lastPlace === myId());
function currentEvent() { const s = season(); return s.find((e) => e.status !== 'final') || s.at(-1) || null; }
const golferName = (id) => { const b = board(), g = b && b.golfers.find((x) => x.id === id); if (g) return g.name; for (const p of Object.values(S.picks)) if (p.names && p.names[id]) return p.names[id]; return (TOUR.find((x) => x.id === id) || { name: id }).name; };

function week() {
  const e = ev(); if (!e) return null;
  const input = SN.weekInput({ ev: e, events: S.events, players: S.players, board: board(), picks: S.picks, moves: S.moves, now: now() });
  if (!seesAll(e)) input.pids = input.pids.filter((p) => p === myId()); // nobody else's picks are visible yet
  return { ...E.scoreEvent(input), input };
}
// Saved result once a week is final (so later code changes can't alter history), live math before that.
function weekRows(e, w) {
  if (e.summary) return Object.entries(e.summary).map(([pid, s]) => { const a = (e.adjust && e.adjust[pid]) || {}; return { pid, pts: s.pts + (a.pts || 0), tab: s.tab + (a.tab || 0), slots: s.slots, auto: s.auto, moves: ((w && w.players[pid]) || {}).moves || [], adj: a }; });
  return w ? Object.values(w.players).map((p) => ({ ...p })) : [];
}

// ---------- Shell ----------
const TABS = [['week', 'This week'], ['picks', 'My picks'], ['season', 'Season'], ['more', 'More']];
function render() {
  const y = scrollY, shell = S.view === 'main';
  $('tabs').innerHTML = shell ? TABS.map(([k, l]) => `<button class="${S.tab === k ? 'on' : ''}" ${S.tab === k ? 'aria-current="page"' : ''} data-act="tab" data-t="${k}">${l}</button>`).join('') : '';
  $('top').innerHTML = `<div class="in">${shell ? vHead() : '<h1>Grip n Sip</h1>'}</div>`;
  const v = { load: () => '<p class="mute">Loading…</p>', signin: vSignin, setup: vSetupLeague, claim: vClaim, pending: vPending, main: () => ({ week: vWeek, picks: vPicks, season: vSeason, more: vMore })[S.tab]() }[S.view];
  const a = document.activeElement, keep = a && a.id && /INPUT|TEXTAREA/.test(a.tagName) ? { id: a.id, v: a.value, s: a.selectionStart, e: a.selectionEnd } : null;
  $('app').innerHTML = v(); $('sheet').innerHTML = S.sheet ? `<div class="box" role="dialog" aria-modal="true">${S.sheet()}</div>` : '';
  document.documentElement.style.setProperty('--hd', $('top').offsetHeight + 'px');
  if (keep && $(keep.id)) { const n = $(keep.id); n.value = keep.v; n.focus({ preventScroll: true }); try { n.setSelectionRange(keep.s, keep.e); } catch {} }
  scrollTo(0, y);
}
function vHead() {
  if (S.tab === 'season' || S.tab === 'more') return `<div class="brand"><span>Grip n Sip</span></div><h1>${S.tab === 'season' ? 'Season standings' : 'More'}</h1>`;
  const e = ev(), s = season(); if (!e) return '<h1>Grip n Sip</h1>';
  const i = s.findIndex((x) => x.id === e.id);
  return `<div class="brand"><span>Week ${i + 1} of ${s.length}</span><span>${e.major ? 'Major · double points' : ''}</span></div>
    <div class="wk"><h1>${esc(e.short)}</h1><button data-act="ev" data-id="${i > 0 ? s[i - 1].id : ''}" ${i > 0 ? '' : 'disabled'} aria-label="Previous week">‹</button><button data-act="ev" data-id="${s[i + 1] ? s[i + 1].id : ''}" ${s[i + 1] ? '' : 'disabled'} aria-label="Next week">›</button></div>
    <div class="st">${statusLine(e)}</div>`;
}
function statusLine(e) {
  const b = board(), lock = E.deadlineFor(e, myId());
  if (e.status === 'final') return 'Final';
  if (now() < lock) return `Your picks lock in <b>${left(lock)}</b> · ${when(lock)}${e.teeSet ? '' : ' (estimated)'}`;
  if (!revealed(e)) return `Picks are locked. Everyone's picks show at the first tee shot, in <b>${left(e.firstTee)}</b>`;
  if (!b) return 'Waiting for live scores';
  if (b.state === 'post') return 'Round 4 complete. Waiting to be made official';
  const age = b.at ? Math.round((now() - b.at) / 6e4) : 0;
  return `Round ${b.period || 1} · live${age > 4 ? ` · scores are ${plural(age, 'minute')} old` : ''}`;
}

// ---------- This week ----------
function vWeek() {
  const e = ev(); if (!e) return '<p>No tournaments are set up yet.</p>';
  const w = week(), rows = weekRows(e, w);
  const seg = `<div class="seg">${btn('sub', 'League', { t: 'league' }, S.sub === 'league' ? 'on' : '')}${btn('sub', 'Golfers', { t: 'field' }, S.sub === 'field' ? 'on' : '')}</div>`;
  if (S.sub === 'field') return seg + vField(e, w);
  if (!seesAll(e) && e.status !== 'final') {
    return `${seg}<h2>Who's in</h2><p class="mute">Picks stay hidden until the first tee shot.${e.lastPlace ? ` ${esc(nameOf(e.lastPlace))} is in last place, so sees them as they come in and can pick until the first tee shot.` : ''}</p>
      <div class="list">${active().map((p) => `<div class="row"><span class="grow">${esc(p.name)}</span>${S.submitted.has(p.id) ? '<span class="good"><b>Picks in</b></span>' : '<span class="mute">Not yet</span>'}</div>`).join('')}</div>`;
  }
  rows.sort((a, b) => b.pts - a.pts || a.tab - b.tab || nameOf(a.pid).localeCompare(nameOf(b.pid)));
  const live = e.status !== 'final';
  return `${seg}${live && w && w.noCut && revealed(e) ? '<p class="note">No cut this week. The bottom half of the final standings counts as missed cuts.</p>' : ''}
    <div class="list">${rows.map((p) => {
    const rank = 1 + rows.filter((x) => x.pts > p.pts).length, open = S.open === p.pid;
    return `<div class="who ${p.pid === myId() ? 'me' : ''}" data-act="open" data-id="${p.pid}" role="button" tabindex="0" aria-expanded="${open}"><div class="row"><span class="rk">${rank}</span><div class="grow"><div class="nm">${esc(nameOf(p.pid))}</div>
        <div class="plates">${p.slots.map((s) => plate(s, e)).join('') || '<span class="mute">No picks yet</span>'}</div></div><div class="r"><div class="pts">${p.pts}</div><div class="mute">$${p.tab}</div></div></div></div>
        ${open ? `<div class="open">${lineup(p, e)}${moveLog(p.moves)}${p.auto ? '<p class="mute">No picks were sent in, so these are the last five golfers off.</p>' : ''}${p.adj && (p.adj.pts || p.adj.tab) ? `<p class="mute">Commissioner correction: ${p.adj.pts || 0} points, $${p.adj.tab || 0}. ${esc(p.adj.why || '')}</p>` : ''}</div>` : ''}`;
  }).join('')}</div>${rows.length ? '' : '<p class="mute">No picks to show.</p>'}`;
}
const slotGolfer = (s, e) => { const b = board(e.id); return (b && b.golfers.find((g) => g.id === s.id)) || null; };
function plate(s, e, big) {
  const g = slotGolfer(s, e), t = s.cut ? (g && g.out) || 'CUT' : g ? posText(g) : s.pos ? s.pos : '–';
  return `<span class="pl ${big ? 'big' : ''} ${s.cut ? 'cut' : s.pos && s.pos <= 10 ? 'hit' : ''}">${esc(t)}</span>`;
}
const tags = (s) => `<span class="tagz">${s.legal === false ? '<span class="tag ill">Illegal pick</span>' : ''}${s.hio ? '<span class="tag hio">Hole in one 2x</span>' : ''}${s.dd ? '<span class="tag dd">Doubled</span>' : ''}${s.gh ? '<span class="tag gh">Golden Hammer 3x</span>' : ''}${s.id !== s.orig ? '<span class="tag">Swapped in</span>' : ''}${s.maybeCut ? '<span class="tag ill">Bottom half</span>' : ''}</span>`;
function lineup(p, e, extra) {
  const b = board(e.id);
  return p.slots.map((s) => {
    const g = slotGolfer(s, e), rk = s.rankPts ?? s.rank, pl = s.placePts ?? s.pts - (rk || 0);
    return `<div class="g">${plate(s, e, true)}<div class="grow"><b>${esc(s.name && s.name !== s.id ? s.name : golferName(s.id))}</b> ${tags(s)}<div class="mute">${g && b ? [g.par, thru(g, b)].filter(Boolean).join(' · ') : ''}${s.pts ? `${g ? ' · ' : ''}${pl} place${rk ? ` + ${rk} odds` : ''}` : ''}</div></div><div class="pts">${s.pts}</div></div>${extra ? extra(s, g) : ''}`;
  }).join('');
}
function moveLog(moves) {
  if (!moves || !moves.length) return '';
  return `<div class="mute" style="padding-top:6px">${moves.map((m) => `<div>${esc(describe(m))} · ${when(m.at)}${m.ok ? (m.cost ? ` · ${plural(m.cost, 'mulligan')}` : '') : ` · <span class="bad">didn't count: ${esc(m.why)}</span>`}${S.isAdmin && ev().status !== 'final' ? ` <button class="small ghost danger" data-act="voidMove" data-id="${m.id}">Remove</button>` : ''}</div>`).join('')}</div>`;
}
const describe = (m) => (m.type === 'swap' ? `Swapped ${golferName(m.out)} for ${golferName(m.in)}` : m.type === 'double' ? `Doubled down on ${golferName(m.golfer)}` : `Golden Hammer on ${golferName(m.golfer)}`);

function vField(e, w) {
  const b = board(); if (!b || !b.golfers.length) return `<p>The field isn't posted yet. It usually shows up a few days before the tournament.</p>`;
  const show = seesAll(e) && w, own = {}; if (show) for (const p of Object.values(w.players)) for (const s of p.slots) (own[s.id] ||= []).push(nameOf(p.pid));
  const ranks = w ? w.input.ev.ranks : {}, q = E.norm(S.q);
  return `<input id="q" placeholder="Search golfers" value="${esc(S.q)}" aria-label="Search golfers"><div class="list">${b.golfers.filter((g) => !q || E.norm(g.name).includes(q)).slice(0, q ? 200 : 170).map((g) => `<div class="row"><span class="pl big ${g.out ? 'cut' : g.pos && g.pos <= 10 ? 'hit' : ''}">${posText(g)}</span><div class="grow"><b>${esc(g.name)}</b>${w && show && w.hio[g.id] ? ' <span class="tag hio">Hole in one</span>' : ''}<div class="mute">${ranks[g.id] ? `Odds rank ${ranks[g.id]}` : 'Not on the odds list'}${own[g.id] ? ` · ${esc(own[g.id].join(', '))}` : ''}</div></div><div class="r"><b>${esc(g.par || '')}</b><div class="mute">${thru(g, b)}</div></div></div>`).join('')}</div>`;
}

// ---------- My picks ----------
function vPicks() {
  const e = ev(), pid = myId(); if (!e) return '<p>No tournaments are set up yet.</p>';
  if (e.status === 'final') { const r = weekRows(e, week()).find((x) => x.pid === pid); return r ? `<h2>${r.pts} points, $${r.tab} on the tab</h2><div>${lineup(r, e).replaceAll('class="g"', 'class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"')}</div>` : '<p>You had no picks this week.</p>'; }
  const w = week(), me = w.players[pid]; if (!me) return '<p>Your account isn\'t linked to a player.</p>';
  return now() < E.deadlineFor(e, pid) ? vChoose(e, w, me) : vMine(e, w, me);
}
function vChoose(e, w, me) {
  const b = board(), bag = w.input.before[myId()] || { used: [] }, saved = (S.picks[myId()] || {}).golfers || [], posted = !!(b && b.golfers.length);
  const last = e.lastPlace === myId() ? `<p class="note">You're in last place, so you can see everyone's picks under This week and have until the first tee shot to send yours.</p>` : '';
  if (!posted && SN.isTeams(e)) return `${last}<h2>Teams not posted yet</h2><p>This is a team event. You can pick as soon as ESPN posts the teams, usually a few days before the first round.</p>`;
  const d = S.draft || (S.draft = saved.slice()), ranks = w.input.ev.ranks, used = new Set(bag.used), q = E.norm(S.q);
  const all = [...(posted ? b.golfers.filter((g) => !g.out) : []), ...SN.notInField(e, b).map((g) => ({ ...g, off: posted }))].filter((g) => !q || E.norm(g.name).includes(q));
  const az = (x, y) => E.lastName(x.name).localeCompare(E.lastName(y.name)) || x.name.localeCompare(y.name);
  const odds = all.filter((g) => ranks[g.id]).sort((x, y) => ranks[x.id] - ranks[y.id] || az(x, y)), rest = all.filter((g) => !ranks[g.id]).sort(az);
  const changed = d.join() !== saved.join(), hasRanks = Object.keys(ranks).length;
  const row = (g) => { const no = g.members.some((m) => used.has(m)), on = d.includes(g.id); return `<button class="pick ${on ? 'on' : ''}" data-act="pick" data-id="${g.id}" ${no && !on ? 'disabled' : ''} aria-pressed="${on}"><span class="odds">${ranks[g.id] || '–'}</span><span class="grow">${esc(g.name)}${no ? ' <span class="tag">Used in last 2 weeks</span>' : ''}${g.off ? ' <span class="tag ill">Not in the field</span>' : ''}</span><span class="ck">${on ? '✓' : ''}</span></button>`; };
  const offPicks = posted ? d.filter((id) => !b.golfers.some((g) => g.id === id)) : [];
  return `${last}<div class="slots" aria-label="Your five picks">${[0, 1, 2, 3, 4].map((i) => (d[i] ? `<button class="f" data-act="pick" data-id="${d[i]}" aria-label="Remove ${esc(golferName(d[i]))}">${esc(golferName(d[i]).split(' / ').map((x) => x.replace(/ (II|III|IV|Jr\.?)$/, '').split(' ').at(-1)).join(' / '))}</button>` : `<button disabled>Pick ${i + 1}</button>`)).join('')}</div>
    <input id="q" placeholder="Search golfers" value="${esc(S.q)}" aria-label="Search golfers">
    ${posted ? '' : '<p class="note">The field isn\'t posted yet. A golfer who doesn\'t end up playing counts as a missed cut, so check your picks again before lock.</p>'}
    ${offPicks.length ? `<p class="note red">${esc(offPicks.map(golferName).join(', '))} ${offPicks.length > 1 ? 'aren\'t' : 'isn\'t'} in the posted field. Anyone who doesn't play counts as a missed cut.</p>` : ''}
    ${hasRanks ? `${odds.length ? `<h3>On the odds list</h3><p class="mute">A top-10 finish adds his odds rank to your points.</p>${odds.map(row).join('')}` : ''}` : '<p class="mute">The odds list for this week isn\'t posted yet.</p>'}
    ${rest.length ? `<h3>${hasRanks ? 'Everyone else, A to Z' : 'All golfers, A to Z'}</h3>${hasRanks ? '<p class="mute">Not on the odds list, so no odds points.</p>' : ''}${rest.map(row).join('')}` : ''}${odds.length + rest.length ? '' : '<p>No golfer by that name. Check the spelling, or try just his last name.</p>'}
    <div class="bar">${btn('savePicks', saved.length && !changed ? 'Picks are in. Change them until lock' : d.length < 5 ? `Pick ${5 - d.length} more` : saved.length ? 'Save new picks' : 'Submit picks', {}, 'primary wide', d.length < 5 || !changed)}</div>`;
}
function vMine(e, w, me) {
  const win = E.mulliganWindow(w.input.ev, now()), ctx = (type, x) => E.checkMove({ type, at: now(), ...x }, { p: me, ev: w.input.ev, byId: byId(), hio: w.hio, hammered: w.hammered, major: e.major });
  return `<div class="bag"><div><b>${me.pts}</b><span>points this week</span></div><div><b>${me.mullLeft}</b><span>mulligans left</span></div><div><b>${me.hammerLeft ? '1' : '0'}</b><span>Golden Hammer</span></div></div>
    <p class="mute">${win.open ? `A swap or double down costs <b>${plural(win.cost, 'mulligan')}</b> until round ${win.before} starts${win.closes ? ` (${when(win.closes)})` : ''}.` : esc(win.why)}${e.major ? ' Only one swap in a major, and no Golden Hammer.' : ''}</p>
    ${me.slots.map((s) => { const g = byId()[s.id], dd = ctx('double', { golfer: s.id }), gh = ctx('hammer', { golfer: s.id });
    return `<div class="card">${lineup({ slots: [s] }, e).replace('class="g"', 'class="row"')}
      ${win.open || !gh.why ? `<div class="acts">${btn('swapPick', 'Swap', { id: s.id }, 'small', !win.open || me.mullLeft < win.cost || (e.major && me.swaps >= 1))}${btn('ask', s.dd ? 'Doubled' : 'Double down', { type: 'double', id: s.id }, 'small', !!dd.why)}${e.major ? '' : btn('ask', s.gh ? 'Hammered' : 'Golden Hammer', { type: 'hammer', id: s.id }, gh.why ? 'small' : 'small gold', !!gh.why)}</div>` : ''}${hammerNote(me, g, gh, e)}</div>`; }).join('')}
    ${me.auto ? '<p class="note">Your picks weren\'t in on time, so you have the last five golfers to tee off.</p>' : ''}${moveLog(me.moves)}`;
}
function hammerNote(me, g, gh, e) {
  if (e.major || !me.hammerLeft || !g || g.out || g.round < 3) return '';
  if (gh.why) return `<p class="mute">${esc(gh.why)}</p>`;
  return `<p class="mute">Golden Hammer is open until he tees off on 10. ${g.thru ? `He's through ${g.thru}.` : `He tees off ${when(g.tee)}.`}</p>`;
}
const byId = () => Object.fromEntries(((board() || {}).golfers || []).map((g) => [g.id, g]));

// ---------- Season ----------
function vSeason() {
  const s = season(), P = active(), done = s.filter((e) => e.summary), cur = currentEvent();
  let T = E.seasonTotals(s, P), liveOn = false;
  const base = E.rankRows(structuredClone(T)), was = Object.fromEntries(base.map((r) => [r.pid, r.rank]));
  if (S.live && cur && !cur.summary && cur.id === S.evId && revealed(cur) && board()) { const w = week(); for (const p of Object.values(w.players)) if (T[p.pid]) { T[p.pid].pts += p.pts; T[p.pid].tab += p.tab; T[p.pid].mull -= p.mullUsed; if (p.hammer) T[p.pid].hammer = false; T[p.pid].weekPts = p.pts; } liveOn = true; }
  const rows = E.rankRows(T), pot = rows.reduce((a, r) => a + r.tab, 0), pay = E.payouts(rows, pot), moving = done.length > 0;
  const canLive = cur && !cur.summary && revealed(cur);
  return `${canLive ? `<label class="row" style="padding:4px 0 8px"><input type="checkbox" id="liveT" ${S.live ? 'checked' : ''}><span>Include live ${esc(cur.short)} points</span></label>` : ''}
    <table><thead><tr><th>#</th><th>Player</th><th class="r">Pts</th><th class="r">Tab</th><th class="r">Mull</th><th class="r">GH</th></tr></thead><tbody>${rows.map((r) => { const mv = liveOn && moving ? was[r.pid] - r.rank : 0; return `<tr data-act="player" data-id="${r.pid}" tabindex="0" role="button" class="${r.pid === myId() ? 'me' : ''} ${pay[r.pid] && pot ? 'paid' : ''}"><td>${r.rank}</td><td><b>${esc(r.name)}</b>${mv ? ` <span class="${mv > 0 ? 'good' : 'bad'}">${mv > 0 ? '▲' : '▼'}${Math.abs(mv)}</span>` : ''}</td><td class="r"><b>${r.pts}</b></td><td class="r">$${r.tab}</td><td class="r">${r.mull}</td><td class="r">${r.hammer ? '1' : '0'}</td></tr>`; }).join('')}</tbody></table>
    <h2>The pot: $${pot}</h2><p class="mute">If the season ended now:</p><div class="list">${rows.filter((r) => pay[r.pid]).map((r) => `<div class="row"><span class="grow">${ord(r.rank)}: ${esc(r.name)}</span><b>$${pay[r.pid].toFixed(2)}</b></div>`).join('')}</div><p class="mute">Mull = mulligans left. GH = Golden Hammer still available.</p>`;
}
function playerSheet(pid) {
  return () => { const T = E.seasonTotals(season(), S.players)[pid], wk = T.weeks.slice().reverse();
    return `<div class="row"><h2 class="grow">${esc(nameOf(pid))}</h2>${btn('close', 'Close', {}, 'small')}</div><p>${T.pts} points · $${T.tab} tab · ${plural(T.mull, 'mulligan')} left · Golden Hammer ${T.hammer ? 'available' : 'used'}</p>
    ${wk.length ? `<table><thead><tr><th>Week</th><th class="r">Pts</th><th class="r">Tab</th></tr></thead><tbody>${wk.map((x) => { const e = S.events.find((y) => y.id === x.ev); return `<tr data-act="gotoWeek" data-id="${x.ev}" data-p="${pid}"><td>${esc(e.short)}</td><td class="r"><b>${x.pts}</b></td><td class="r">$${x.tab}</td></tr>`; }).join('')}</tbody></table>` : '<p class="mute">No finished weeks yet.</p>'}`; };
}

// ---------- More ----------
const NOTES = [['odds', 'Odds list posted', 'When the week\'s odds are in, usually Tuesday night'], ['lock', 'Picks reminder', '24 hours and 2 hours before lock, if yours aren\'t in'], ['moves', 'Mulligans and hammers', 'When anyone swaps, doubles down or uses a Golden Hammer'], ['lead', 'Weekly lead changes', 'When someone new takes the lead'], ['cut', 'My golfers: cuts', 'When one of yours misses the cut or withdraws'], ['top10', 'My golfers: top 10', 'When one of yours moves into the top 10'], ['final', 'Final results', 'When the week is official']];
function vMore() {
  const n = (S.me && S.me.notify) || {};
  return `${S.isAdmin ? `<h2>Commissioner</h2><div class="list">${[['cWeek', 'Run this week', 'Tee times, odds list, missing picks, make it official'], ['cSched', 'Schedule', 'Choose which tournaments count'], ['cPeople', 'Players and logins', `Approve accounts, bonus mulligans${S.pendingCount ? ` · ${S.pendingCount} waiting` : ''}`]].map(([a, l, d]) => `<div class="row" data-act="${a}" role="button" tabindex="0" style="cursor:pointer"><span class="grow"><b>${l}</b><br><span class="mute">${d}</span></span><span>›</span></div>`).join('')}</div>` : ''}
    <h2>Notifications</h2>${NATIVE ? `<div class="row"><span class="grow">${S.me && (S.me.fcmTokens || []).length ? 'On for this account' : 'Off on this phone'}</span>${btn('enablePush', 'Turn on', {}, 'small primary')}</div>` : '<p class="mute">Alerts go to the iPhone app. You can choose them here.</p>'}
    <div class="list">${NOTES.map(([k, l, d]) => `<label class="row"><input type="checkbox" data-note="${k}" ${n[k] ? 'checked' : ''}><span class="grow">${l}<br><span class="mute">${d}</span></span></label>`).join('')}</div>
    <h2>Rule book</h2>${vRules()}
    <h2>2026 season</h2><details><summary>Final standings</summary><table><tbody>${HISTORY.standings.map((r, i) => `<tr><td>${i + 1}</td><td>${esc(r.name)}</td><td class="r"><b>${r.pts}</b></td><td class="r">$${r.tab}</td></tr>`).join('')}</tbody></table></details>
    <details><summary>Weekly winners</summary><table><tbody>${HISTORY.weeks.map((x) => `<tr><td>${esc(x.name)}</td><td>${esc(x.winner)}</td><td class="r"><b>${x.pts}</b></td></tr>`).join('')}</tbody></table></details>
    <h2>Account</h2><p>${esc((S.me && S.me.name) || '')}<br><span class="mute">${esc((S.me && S.me.email) || '')}</span></p><div class="row wrap">${btn('signOut', 'Sign out', {}, 'small')}${btn('deleteMe', 'Delete my login', {}, 'small ghost danger')}</div>`;
}
function vRules() {
  const R = E.RULES, sec = (t, li) => `<details class="rules"><summary>${t}</summary><ul>${li.map((x) => `<li>${x}</li>`).join('')}</ul></details>`;
  return sec('Picks', ['Five golfers every week, in 1 hour before the first tee shot.', 'Last place collects the picks and has until the first tee shot.', "You can't pick anyone from your last 2 weeks, including golfers you swapped in or out.", 'No picks in on time: you get the last five golfers to tee off. An illegal one counts as a cut.'])
    + sec('Points', [`Top 10: ${R.place.map((p, i) => `${ord(i + 1)} ${p}`).join(', ')}. Ties all get the points for that place.`, 'Majors are double.', 'Hole in one: if you\'re the only one to submit a golfer, his place points double (4x in a major) and nobody can swap to him.', 'A top-10 golfer also earns his odds rank from the weekly list. Odds points never multiply.', 'Golfers at the same odds share the average of their places: three tied for 20, 21 and 22 all get 21. Halves round down.', 'Golfers you swap in don\'t earn odds points.'])
    + sec('Mulligans', ['10 a season, plus Sip Trip awards.', 'Swap to another golfer, or double down for one extra normal week\'s place points.', 'Each costs 1 before round 2, 2 before round 3, 3 before round 4.', 'One swap per major. One double down per golfer per week.'])
    + sec('Golden Hammer', ['One a season, not in a major. Triples a golfer\'s place points for the week.', 'Use it before his tee shot on hole 10 on Saturday. First to claim a golfer gets him.'])
    + sec('Money', ['$5 for each golfer who misses the cut. Withdrawals count.', 'No-cut events: the top half and ties made the cut.', 'Pot pays 50%, 25%, 15% and 10%.', '48 hours after scores post to dispute a mistake that hurts you.']);
}

// ---------- Commissioner ----------
const head = (t) => `<div class="row"><h2 class="grow">${t}</h2>${btn('close', 'Close', {}, 'small')}</div>`;
function cWeek() {
  const e = ev(), b = board(), miss = active().filter((p) => !S.submitted.has(p.id)), pr = e.rankText ? SN.readOdds(e, b) : null;
  const loc = e.firstTee ? new Date(e.firstTee - new Date(e.firstTee).getTimezoneOffset() * 6e4).toISOString().slice(0, 16) : '';
  return `${head(esc(e.short))}
    <h3>First tee shot</h3><p class="mute">${e.teeSet ? 'From ESPN\'s posted tee times.' : 'ESPN hasn\'t posted tee times. This early guess keeps picks from staying open too long.'}</p><div class="row"><input type="datetime-local" id="tee" value="${loc}" aria-label="First tee shot">${btn('saveTee', 'Save')}</div>
    <h3>Odds list</h3><p class="mute">This fills in by itself Tuesday at 11 PM. To enter or fix it by hand, put one golfer per line with the odds. Golfers at the same odds share their average rank, rounded down.</p>${e.rankText ? `<p class="mute">From ${esc(e.rankFrom || 'the commissioner')}${e.rankAt ? `, ${when(e.rankAt)}` : ''}.</p>` : e.oddsError ? `<p class="note red">Automatic pull hasn't worked yet: ${esc(e.oddsError)}</p>` : ''}<textarea id="odds" aria-label="Odds list" placeholder="1. Scottie Scheffler +350">${esc(e.rankText || '')}</textarea>
    ${pr ? `<p class="${pr.unmatched.length ? 'bad' : 'good'}">${plural(Object.keys(pr.ranks).length, 'golfer')} matched.${pr.unmatched.length ? ` Not recognized: ${esc(pr.unmatched.map((u) => `${u.rank}. ${u.name}`).join(', '))}` : ''}${pr.missingOdds ? ` ${plural(pr.missingOdds, 'golfer')} listed without odds, so any ties there can\'t be averaged.` : ''}</p>` : ''}${btn('saveOdds', 'Save odds list', {}, 'wide')}
    ${e.status !== 'final' ? `<h3>Enter picks for someone</h3><p class="mute">${miss.length ? `Not in yet: ${esc(miss.map((p) => p.name).join(', '))}` : 'Everyone is in.'}</p><select id="pfor" aria-label="Player">${active().map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><textarea id="ptxt" style="min-height:120px;margin-top:6px" aria-label="Five golfers" placeholder="Five golfers, one per line"></textarea>${btn('savePicksFor', 'Save their picks', {}, 'wide')}` : ''}
    <h3>Result</h3>${e.status === 'final' ? `<p>This week is official.</p>${btn('reopen', 'Reopen week', {}, 'danger wide')}<h3>Fix a score</h3><select id="afor" aria-label="Player">${active().map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select><div class="row" style="margin-top:6px"><input id="apts" type="number" placeholder="+/- points" aria-label="Points change"><input id="atab" type="number" placeholder="+/- $" aria-label="Tab change"></div><input id="awhy" placeholder="Reason" aria-label="Reason" style="margin:6px 0">${btn('saveAdj', 'Save correction', {}, 'wide')}`
    : `<p class="mute">${b && b.state === 'post' ? 'The tournament is over. Making it official locks in points, tabs and mulligans.' : 'You can make it official when the tournament ends.'}</p>${btn('finalize', 'Make it official', {}, 'primary wide', !(b && b.state === 'post'))}`}`;
}
const cSched = () => `${head('Schedule')}<p class="mute">Checked tournaments count this season.</p><div class="list">${S.events.slice().sort((a, b) => a.start.localeCompare(b.start)).map((e) => `<label class="row"><input type="checkbox" data-ev-on="${e.id}" ${e.on !== false ? 'checked' : ''} ${e.status === 'final' ? 'disabled' : ''}><span class="grow">${esc(e.short)}${e.major ? ' <span class="tag dd">Major</span>' : ''}<br><span class="mute">${new Date(e.start + 'T12:00').toLocaleDateString([], { month: 'short', day: 'numeric' })}</span></span></label>`).join('')}</div>`;
const cPeople = () => { const U = S.users || [], T = E.seasonTotals([], S.players);
  return `${head('Players and logins')}${S.users ? '' : '<p class="mute">Loading…</p>'}<div class="list">${S.players.slice().sort((a, b) => a.name.localeCompare(b.name)).map((p) => { const u = U.find((x) => x.playerId === p.id);
    return `<div class="row wrap"><div class="grow"><b>${esc(p.name)}</b>${u && u.role === 'admin' ? ' <span class="tag">Commissioner</span>' : ''}<br><span class="mute">${u ? esc(u.email) + (u.status === 'approved' ? '' : ' · waiting for you') : 'No login yet'}</span></div>${u && u.status !== 'approved' ? btn('approve', 'Approve', { uid: u.uid }, 'small primary') : ''}${u && u.role !== 'admin' ? btn('rmUser', S.sure === u.uid ? 'Tap again' : 'Remove login', { uid: u.uid, p: p.id }, 'small ghost danger') : ''}<label class="row mute">Bonus mulligans <input type="number" min="0" max="9" style="width:64px" data-bonus="${p.id}" value="${p.bonus || 0}"></label></div>`; }).join('')}</div>
    <h3>Add a player</h3><div class="row"><input id="newP" placeholder="Name" aria-label="Name">${btn('addPlayer', 'Add')}</div>`; };

// ---------- Sign in ----------
const AERR = { 'auth/invalid-credential': 'Wrong email or password.', 'auth/wrong-password': 'Wrong email or password.', 'auth/user-not-found': 'No account with that email.', 'auth/email-already-in-use': 'There is already an account with that email. Sign in instead.', 'auth/weak-password': 'Use a password of at least 6 characters.', 'auth/invalid-email': "That email address doesn't look right.", 'auth/too-many-requests': 'Too many tries. Wait a minute and try again.', 'auth/operation-not-allowed': 'That sign-in method is not turned on in Firebase yet.', 'auth/network-request-failed': 'No connection. Check your signal and try again.', 'auth/requires-recent-login': 'Sign out, sign back in, then try again.' };
const authMsg = (e) => AERR[e && e.code] || (e && e.message) || 'Something went wrong.';
function vSignin() {
  const up = S.mode === 'up';
  return `<div class="seg" style="margin-top:12px">${btn('mode', 'Sign in', { m: 'in' }, up ? '' : 'on')}${btn('mode', 'New account', { m: 'up' }, up ? 'on' : '')}</div>
    <form id="signForm"><label class="f" for="em">Email</label><input id="em" type="email" autocomplete="email" required><label class="f" for="pw">Password</label><input id="pw" type="password" autocomplete="${up ? 'new-password' : 'current-password'}" minlength="6" required><button class="primary wide" style="margin-top:14px" type="submit">${up ? 'Create account' : 'Sign in'}</button></form>
    ${up ? '' : btn('resetPw', 'Forgot password?', {}, 'ghost small')}
    <p class="mute" style="text-align:center">or</p>${NATIVE ? btn('apple', 'Sign in with Apple', {}, 'apple wide') : btn('google', 'Continue with Google', {}, 'wide')}${S.err ? `<p class="note red" role="alert">${esc(S.err)}</p>` : ''}`;
}
const vSetupLeague = () => `<h2>Set up the league</h2><p>You're the first one here, so you're the commissioner. This adds the 18 players from 2026 and the ${S.year} PGA Tour schedule from Pebble Beach through The Open. You can change both afterward.</p>${btn('setupLeague', S.busy ? 'Setting up…' : `Set up ${S.year}`, {}, 'primary wide', S.busy)}`;
const vClaim = () => `<h2>Which player are you?</h2><div class="list">${active().filter((p) => !S.claims.has(p.id)).map((p) => `<div class="row"><b class="grow">${esc(p.name)}</b>${btn('claim', "That's me", { id: p.id }, 'small')}</div>`).join('') || '<p>Everyone already has a login. Ask the commissioner to add you.</p>'}</div>${btn('signOut', 'Sign out', {}, 'ghost small')}`;
const vPending = () => `<h2>Waiting for the commissioner</h2><p>You're signed up as ${esc(S.me.name)}. The commissioner needs to approve you before you can see the league or make picks. This page updates by itself.</p>${btn('signOut', 'Sign out', {}, 'ghost small')}`;

// ---------- Loading and live updates ----------
let subs = [], evSubs = [], subKey = '';
const drop = (a) => { a.splice(0).forEach((f) => { try { f && f(); } catch {} }); };
async function route() {
  drop(subs); drop(evSubs); subKey = ''; S.me = null; S.isAdmin = false; S.sheet = null;
  if (!S.user) { S.view = 'signin'; return render(); }
  const [me, admin] = await Promise.all([store.getUser(S.user.uid).catch(() => null), store.getAdmin().catch(() => null)]);
  S.me = me; S.isAdmin = !!(me && me.role === 'admin');
  if (!me && (!admin || admin.uid === S.user.uid)) { S.amFirst = true; S.year = new Date(now()).getMonth() >= 7 ? new Date(now()).getFullYear() + 1 : new Date(now()).getFullYear(); }
  if (!admin) { S.view = 'setup'; return render(); }
  subs.push(store.watchPlayers((p) => { S.players = p; render(); }, fail));
  if (!me) { S.claims = await store.listClaims().catch(() => new Set()); S.view = 'claim'; return render(); }
  subs.push(store.watchUser(S.user.uid, (u) => { if (!u) return route(); const was = S.me.status; S.me = u; if (was !== u.status) route(); else render(); }));
  if (me.status !== 'approved') { S.view = 'pending'; return render(); }
  S.view = 'main';
  subs.push(store.watchEvents((e) => { S.events = e; if (!S.evId || !ev()) { const c = currentEvent(); S.evId = c && c.id; } watchEvent(); render(); }, fail));
  if (S.isAdmin) loadUsers();
  A.refreshPush();
}
async function loadUsers() { S.users = await store.listUsers().catch(() => S.users); S.pendingCount = (S.users || []).filter((u) => u.status === 'pending').length; render(); }
function watchEvent() {
  const e = ev(); if (!e || S.view !== 'main') return;
  const all = !!seesAll(e) || e.status === 'final', key = `${e.id}|${all}`; if (key === subKey) return;
  if (!subKey.startsWith(e.id + '|')) { S.picks = {}; S.moves = []; S.submitted = new Set(); S.draft = null; }
  subKey = key; drop(evSubs);
  evSubs.push(store.watchPicks(e.id, myId(), all, (p) => { S.picks = p; render(); }, fail), store.watchMoves(e.id, (m) => { S.moves = m.filter((x) => x.at); render(); }, fail), store.watchSubmitted(e.id, (s) => { S.submitted = s; render(); }, fail));
  loadBoard();
}
let boardAt = {};
async function loadBoard(force) {
  const e = ev(); if (!e) return; const t = now(), b = board();
  if (b && e.status === 'final' && !force) return;
  const every = e.status === 'final' ? 1e12 : revealed(e) ? 60e3 : 10 * 60e3;
  if (!force && boardAt[e.id] && Date.now() - boardAt[e.id] < every - 2000) return; boardAt[e.id] = Date.now();
  try {
    let nb = e.status === 'final' ? await store.getBoard(e.id).catch(() => null) : null;
    if (!nb) { try { nb = E.parseBoard(await api.leaderboard(e.id)); } catch { nb = null; } if (nb && !nb.golfers.length && b) nb = null; if (!nb) nb = await store.getBoard(e.id).catch(() => null); else nb.at = t; }
    if (nb) { S.boards[e.id] = nb; render(); if (S.isAdmin && e.status !== 'final') { const p = SN.teePatch(e, nb, t); if (Object.keys(p).length) await store.updateEvent(e.id, p); } }
  } catch (x) { console.warn('board', x); }
}

// ---------- Actions ----------
const close = () => { S.sheet = null; render(); };
const A = {
  tab(d) { S.tab = d.t; S.q = ''; S.sheet = null; if (d.t !== 'week') S.open = null; if (d.t === 'season') { const c = currentEvent(); if (c && c.id !== S.evId) { S.evId = c.id; watchEvent(); } } render(); scrollTo(0, 0); },
  sub(d) { S.sub = d.t; S.q = ''; render(); }, open(d) { S.open = S.open === d.id ? null : d.id; render(); },
  ev(d) { if (!d.id) return; S.evId = d.id; S.open = null; S.draft = null; S.q = ''; watchEvent(); render(); },
  close, player(d) { S.sheet = playerSheet(d.id); render(); },
  gotoWeek(d) { S.tab = 'week'; S.sub = 'league'; S.sheet = null; S.evId = d.id; S.open = d.p; watchEvent(); render(); scrollTo(0, 0); },
  pick(d) { const i = S.draft.indexOf(d.id); if (i >= 0) S.draft.splice(i, 1); else if (S.draft.length >= 5) return toast('That\'s five. Tap one at the top to take it off.'); else S.draft.push(d.id); render(); },
  async savePicks() {
    const g = S.draft.slice(); try { await store.savePicks(S.evId, myId(), S.user.uid, g, Object.fromEntries(g.map((id) => [id, golferName(id)]))); S.draft = null; toast('Picks are in'); render(); } catch (e) { fail(e); }
  },
  swapPick(d) {
    S.q = ''; S.swapOut = d.id;
    S.sheet = () => { const w = week(), me = w.players[myId()], q = E.norm(S.q), ranks = w.input.ev.ranks, b = board();
      const list = b.golfers.filter((g) => !g.out && !me.slots.some((s) => s.id === g.id) && (!q || E.norm(g.name).includes(q))).map((g) => ({ g, r: E.checkMove({ type: 'swap', out: d.id, in: g.id, at: now() }, { p: me, ev: w.input.ev, byId: byId(), hio: w.hio, hammered: w.hammered, major: ev().major }) }));
      return `${head(`Swap out ${esc(golferName(d.id))}`)}<input id="q" placeholder="Search golfers" value="${esc(S.q)}" aria-label="Search golfers">${list.slice(0, 90).map(({ g, r }) => `<button class="pick" data-act="ask" data-type="swap" data-id="${d.id}" data-in="${g.id}" ${r.why ? 'disabled' : ''}><span class="pl big">${posText(g)}</span><span class="grow">${esc(g.name)}<br><span class="mute">${r.why ? esc(r.why) : [g.par, thru(g, b)].filter(Boolean).join(' · ')}</span></span></button>`).join('')}`; };
    render();
  },
  ask(d) {
    S.sheet = () => { const w = week(), me = w.players[myId()], c = d.type === 'hammer' ? 0 : (E.mulliganWindow(w.input.ev, now()).cost || 0);
      const t = d.type === 'swap' ? `Swap ${esc(golferName(d.id))} for ${esc(golferName(d.in))}?` : d.type === 'double' ? `Double down on ${esc(golferName(d.id))}?` : `Use your Golden Hammer on ${esc(golferName(d.id))}?`;
      return `<h2>${t}</h2><p>${d.type === 'hammer' ? 'His place points triple this week. You only get one all season, and you can\'t undo it.' : `Costs ${plural(c, 'mulligan')}, leaving you ${me.mullLeft - c}. You can't undo it.${d.type === 'swap' ? ' Golfers you swap in don\'t earn odds points.' : ''}`}</p><div class="row">${btn('close', 'Cancel', {}, 'grow')}${btn('go', d.type === 'swap' ? 'Swap' : d.type === 'double' ? 'Double down' : 'Use hammer', d, `grow ${d.type === 'hammer' ? 'gold' : 'primary'}`, S.busy)}</div>`; };
    render();
  },
  async go(d) {
    if (S.busy) return; const w = week(), me = w.players[myId()], m = { pid: myId(), type: d.type, ...(d.type === 'swap' ? { out: d.id, in: d.in } : { golfer: d.id }) };
    const r = E.checkMove({ ...m, at: now() }, { p: me, ev: w.input.ev, byId: byId(), hio: w.hio, hammered: w.hammered, major: ev().major });
    if (r.why) { toast(r.why); return close(); }
    if (d.type === 'hammer') m.late = false; // checked against live scoring at the moment it was used
    S.busy = true; render(); try { await store.addMove(S.evId, m); S.sheet = null; toast(d.type === 'hammer' ? 'Golden Hammer is down' : 'Done'); } catch (e) { fail(e); } S.busy = false; render();
  },
  // Commissioner
  cWeek() { S.sheet = cWeek; render(); }, cSched() { S.sheet = cSched; render(); }, cPeople() { S.sheet = cPeople; render(); loadUsers(); },
  async saveTee() { const v = $('tee').value; if (!v) return; try { await store.updateEvent(S.evId, { firstTee: new Date(v).getTime(), teeSet: true }); toast('Saved'); } catch (e) { fail(e); } },
  async saveOdds() { try { await store.updateEvent(S.evId, { rankText: $('odds').value, rankFrom: 'the commissioner', rankAt: now(), oddsError: null }); toast('Odds list saved'); } catch (e) { fail(e); } },
  async savePicksFor() {
    const b = board(), field = (b && b.golfers) || [], find = (l) => E.matchName(l, field) || E.matchName(l, SN.notInField(ev(), b));
    const lines = $('ptxt').value.split(/\n/).map((x) => x.trim()).filter(Boolean), g = lines.map(find), bad = lines.filter((_, i) => !g[i]);
    if (bad.length) return toast(`Not recognized: ${bad.join(', ')}`); const ids = [...new Set(g.map((x) => x.id))]; if (ids.length !== 5) return toast('Enter five different golfers.');
    try { await store.savePicks(S.evId, $('pfor').value, S.user.uid, ids, Object.fromEntries(g.map((x) => [x.id, x.name]))); $('ptxt').value = ''; toast(`Saved for ${nameOf($('pfor').value)}`); } catch (e) { fail(e); }
  },
  async voidMove(d) { if (S.sure !== d.id) { S.sure = d.id; return toast('Tap Remove again to delete this move.'); } S.sure = null; try { await store.deleteMove(S.evId, d.id); } catch (e) { fail(e); } },
  async finalize() {
    const e = ev(), b = board(), w = week(); if (!b || b.state !== 'post') return;
    try { const r = SN.closeWeek(w.input, { ev: e, events: S.events, players: S.players }); await store.saveBoard(e.id, b); await store.updateEvent(e.id, { summary: r.summary, status: 'final', finalAt: now() }); if (r.next) await store.updateEvent(r.next.id, { lastPlace: r.next.lastPlace }); toast(`${e.short} is official`); close(); } catch (x) { fail(x); }
  },
  async reopen() { if (S.sure !== 'reopen') { S.sure = 'reopen'; return toast('Tap again to reopen. Points come off the standings until you make it official again.'); } S.sure = null; try { await store.updateEvent(S.evId, { status: 'live', summary: null }); toast('Reopened'); } catch (e) { fail(e); } },
  async saveAdj() { const pid = $('afor').value, a = { pts: Number($('apts').value) || 0, tab: Number($('atab').value) || 0, why: $('awhy').value.trim() }; try { await store.updateEvent(S.evId, { adjust: { ...(ev().adjust || {}), [pid]: a } }); toast(`Correction saved for ${nameOf(pid)}`); } catch (e) { fail(e); } },
  async addPlayer() { const n = $('newP').value.trim(); if (!n) return; try { await store.savePlayer({ id: 'p' + Math.random().toString(36).slice(2, 9), name: n, bonus: 0, active: true }); $('newP').value = ''; } catch (e) { fail(e); } },
  async approve(d) { try { await store.updateUser(d.uid, { status: 'approved' }); await loadUsers(); } catch (e) { fail(e); } },
  async rmUser(d) { if (S.sure !== d.uid) { S.sure = d.uid; return render(); } S.sure = null; try { await store.removeUser(d.uid, d.p); await loadUsers(); } catch (e) { fail(e); } },
  async setupLeague() {
    S.busy = true; render();
    try {
      const evs = SN.buildSeason(await api.schedule(S.year), S.year); if (!evs.some((e) => e.on)) throw new Error(`ESPN hasn't posted the ${S.year} schedule yet.`);
      if (!(await store.getAdmin())) await store.claimAdmin(S.user.uid);
      for (const n of HISTORY.roster) await store.savePlayer({ id: E.norm(n).replace(/ /g, '-'), name: n, bonus: 0, active: true });
      for (const { id, ...e } of evs) await store.saveEvent(id, e);
      S.busy = false; await route();
    } catch (e) { S.busy = false; fail(e); render(); }
  },
  async claim(d) { const p = S.players.find((x) => x.id === d.id); try { await store.claimPlayer(S.user.uid, p, S.user.email, S.amFirst); S.amFirst = false; await route(); } catch (e) { fail(e); S.claims = await store.listClaims().catch(() => S.claims); render(); } },
  // Sign in
  mode(d) { S.mode = d.m; S.err = ''; render(); },
  async google() { S.err = ''; try { await FBX.au.signInWithPopup(FBX.auth, new FBX.au.GoogleAuthProvider()); } catch (e) { S.err = authMsg(e); render(); } },
  async apple() { // Apple's own sign-in sheet, then hand Apple's token to Firebase
    S.err = ''; const FA = window.Capacitor.Plugins.FirebaseAuthentication; if (!FA) { S.err = 'Sign in with Apple needs the latest app update.'; return render(); }
    try { const c = (await FA.signInWithApple()).credential; if (!c || !c.idToken) throw new Error('Apple did not return a sign-in token.'); await FBX.au.signInWithCredential(FBX.auth, new FBX.au.OAuthProvider('apple.com').credential({ idToken: c.idToken, rawNonce: c.nonce })); }
    catch (e) { if (/cancel|1001/i.test(String((e && (e.code || e.message)) || e))) return; S.err = authMsg(e); render(); }
  },
  async resetPw() { const em = $('em').value.trim(); if (!em) { S.err = 'Enter your email first.'; return render(); } try { await FBX.au.sendPasswordResetEmail(FBX.auth, em); toast('Password reset email sent'); } catch (e) { S.err = authMsg(e); render(); } },
  async signOut() { A._push = false; S.evId = null; S.boards = {}; await api.signOut(); },
  async deleteMe() {
    if (S.isAdmin) return toast('The commissioner login can\'t be deleted here.'); if (S.sure !== 'me') { S.sure = 'me'; return toast('Tap again to delete your login. Your picks and points stay with the league.'); } S.sure = null;
    try { const u = FBX.auth.currentUser; await store.removeUser(u.uid, S.me.playerId); await FBX.au.deleteUser(u); } catch (e) { toast(authMsg(e)); }
  },
  async refreshPush() {
    const FM = NATIVE && window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseMessaging; if (!FM || A._push) return; A._push = true;
    try { if ((await FM.checkPermissions()).receive !== 'granted') return; const { token } = await FM.getToken(); if (token && !(S.me.fcmTokens || []).includes(token)) await store.addPushToken(S.user.uid, token); } catch {}
  },
  async enablePush() {
    const FM = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.FirebaseMessaging; if (!FM) return toast('Notifications need the latest app update.');
    try { if ((await FM.requestPermissions()).receive !== 'granted') return toast('Notifications are off for Grip n Sip in iPhone Settings.'); const { token } = await FM.getToken(); await store.addPushToken(S.user.uid, token); toast('Notifications are on'); } catch (e) { toast('Could not turn on notifications: ' + (e.message || e)); }
  },
};

function listen() {
  document.addEventListener('click', (x) => { if (x.target.id === 'sheet') return close(); const el = x.target.closest('[data-act]'); if (el && !el.disabled && A[el.dataset.act]) { const { act, ...d } = el.dataset; A[act](d); } });
  document.addEventListener('keydown', (x) => { if (x.key === 'Escape' && S.sheet) close(); const el = x.target; if ((x.key === 'Enter' || x.key === ' ') && el.dataset && el.dataset.act && el.tagName !== 'BUTTON') { x.preventDefault(); el.click(); } });
  document.addEventListener('input', (x) => { if (x.target.id === 'q') { S.q = x.target.value; render(); } });
  document.addEventListener('change', async (x) => {
    const t = x.target, d = t.dataset;
    try {
      if (t.id === 'liveT') { S.live = t.checked; render(); }
      if (d.note) { const n = { ...((S.me && S.me.notify) || {}), [d.note]: t.checked }; S.me.notify = n; await store.updateUser(S.user.uid, { notify: n }); }
      if (d.evOn) await store.updateEvent(d.evOn, { on: t.checked });
      if (d.bonus) { await store.savePlayer({ id: d.bonus, bonus: Math.max(0, Number(t.value) || 0) }); toast('Saved'); }
    } catch (e) { fail(e); }
  });
  document.addEventListener('submit', async (x) => {
    if (x.target.id !== 'signForm') return; x.preventDefault(); S.err = ''; const em = $('em').value.trim(), pw = $('pw').value;
    try { await FBX.au[S.mode === 'up' ? 'createUserWithEmailAndPassword' : 'signInWithEmailAndPassword'](FBX.auth, em, pw); } catch (e) { S.err = authMsg(e); render(); }
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && S.view === 'main') { watchEvent(); loadBoard(); render(); } });
  // Typing isn't interrupted by the clock: the page only redraws itself when nothing is being edited.
  setInterval(() => { if (document.hidden || S.view !== 'main') return; watchEvent(); loadBoard(); const a = document.activeElement; if (!(a && /INPUT|TEXTAREA|SELECT/.test(a.tagName))) render(); }, 15e3);
}
export function startApp(opts) {
  ({ store, FBX, NATIVE, api } = opts); if (opts.now) now = opts.now; listen();
  opts.onUser((u) => { S.user = u; route().catch((e) => { console.error(e); toast('Could not load the league. Check your connection.'); }); });
  return { S, A, render, refresh() { boardAt = {}; S.boards = {}; watchEvent(); loadBoard(true); render(); } };
}
