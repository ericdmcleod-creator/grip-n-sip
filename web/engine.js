// Grip n' Sip scoring engine. No Firebase and no screen code here, so the app, the server program and the tests all use the same math.
// All times are milliseconds. Golfer ids are ESPN ids (strings).

export const RULES = {
  picks: 5,
  place: [30, 20, 15, 10, 8, 6, 4, 3, 2, 1], // 1st..10th
  majorX: 2, hioX: 2, hammerX: 3,
  cutCost: 5,
  mulligans: 10,
  cooldownWeeks: 2,
  majorSwaps: 1,
  lockHours: 1,
  // League rule (confirmed Dec 2026): golfers swapped in don't earn odds-rank points.
  swapRankPoints: false,
  payout: [0.5, 0.25, 0.15, 0.1],
};

// ---------- Names ----------
export const norm = (s) => String(s || '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ł/g, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/\b(jr|sr|ii|iii|iv)\b\.?/g, '').replace(/[.'’`]/g, '').replace(/[^a-z/ ]+/g, ' ').replace(/\s+/g, ' ').trim();
export const lastName = (n) => norm(n).split(' ').at(-1);
const parts = (n) => { const w = norm(n).split(' '); return { first: w[0] || '', last: w.slice(1).join(' ') || w[0] || '' }; };
// Best match for a typed name: exact, then initial + last name, then last name if only one golfer has it.
export function matchName(text, golfers) {
  const t = norm(text); if (!t) return null;
  const exact = golfers.find((g) => norm(g.name) === t); if (exact) return exact;
  if (t.includes('/')) { // team: compare last names in any order
    const lasts = (x) => x.split('/').map((p) => p.trim().split(' ').at(-1)).sort().join('|');
    return golfers.find((g) => norm(g.name).includes('/') && lasts(norm(g.name)) === lasts(t)) || null;
  }
  const q = parts(text), only = (list) => (list.length === 1 ? list[0] : null);
  const same = golfers.filter((g) => parts(g.name).last === q.last);
  if (q.first === q.last) return only(same); // just a last name
  const pre = same.filter((g) => { const f = parts(g.name).first; return f.startsWith(q.first) || q.first.startsWith(f); });
  return only(pre) || only(same.filter((g) => parts(g.name).first[0] === q.first[0]));
}
// Weekly odds list pasted by the commissioner: one golfer per line, e.g. "1. Scottie Scheffler +350". The number and the odds are both optional.
// League rule: golfers at the same odds share the average of the places they take up. Three at +5000 in places 20, 21 and 22 all rank 21.
// Halves round down: two in places 23 and 24 both rank 23.
// Names are looked up in this week's field first, then in extra (the full tour list).
export function parseRanks(text, golfers, extra = []) {
  const list = [];
  for (const raw of String(text || '').split(/\n/)) {
    const m = raw.trim().match(/^T?(\d{1,3})[.):\s-]+(.*)$/i); let name = m ? m[2] : raw.trim(), odds = null;
    const am = name.match(/[\s,(]*([+-])\s?(\d[\d,]*)\)?\s*$/), fr = name.match(/[\s,(]*(\d+)\s*\/\s*(\d+)\)?\s*$/), ev = name.match(/[\s,(]+even\)?\s*$/i);
    if (am) { const n = Number(am[2].replace(/,/g, '')); odds = am[1] === '+' ? n / 100 : 100 / n; } else if (fr) odds = fr[1] / fr[2]; else if (ev) odds = 1;
    const hit = am || fr || ev; if (hit) name = name.slice(0, hit.index); name = name.trim();
    if (/[a-z]/i.test(name)) list.push({ name, odds, num: m ? Number(m[1]) : null });
  }
  const allOdds = list.length > 0 && list.every((x) => x.odds !== null);
  if (allOdds) list.sort((a, b) => a.odds - b.odds); // the price decides the order
  let last = 0;
  list.forEach((x, i) => { // a repeated number ("T20" three times) takes up 20, 21 and 22
    x.place = allOdds ? i + 1 : x.num !== null && x.num > last ? x.num : last + 1; last = x.place;
  });
  const ranks = {}, unmatched = []; let ties = 0;
  for (let i = 0; i < list.length;) {
    let k = i + 1; const same = (a, b) => (a.odds !== null && b.odds !== null ? a.odds === b.odds : a.num !== null && a.num === b.num);
    while (k < list.length && same(list[i], list[k])) k++;
    const rank = Math.floor((list[i].place + list[k - 1].place) / 2); if (k - i > 1) ties++;
    for (; i < k; i++) { const g = matchName(list[i].name, golfers) || matchName(list[i].name, extra); if (!g) unmatched.push({ rank, name: list[i].name }); else if (!(g.id in ranks)) ranks[g.id] = rank; }
  }
  return { ranks, unmatched, ties, missingOdds: list.filter((x) => x.odds === null).length };
}

// ---------- ESPN leaderboard -> compact board ----------
const OUT = /^(CUT|WD|DQ|DNS|MC)$/;
export function parseBoard(json) {
  if (json && json.demo) return json.demo; // demo data is already in this shape
  const e = json && json.events && json.events[0]; if (!e) return null;
  const c = (e.competitions && e.competitions[0]) || {}, t = e.tournament || {}, starts = {};
  const golfers = (c.competitors || []).map((x) => {
    const st = x.status || {}, ty = (st.type && st.type.name) || '';
    const ls = (x.linescores || []).filter((l) => !l.isPlayoff && l.period <= 4), tee = {};
    for (const l of ls) if (l.teeTime) tee[l.period] = Date.parse(l.teeTime);
    if (st.teeTime && st.period <= 4 && !tee[st.period]) tee[st.period] = Date.parse(st.teeTime);
    for (const [r, v] of Object.entries(tee)) if (!starts[r] || v < starts[r]) starts[r] = v;
    const label = String(st.displayValue || '').toUpperCase(), out = /CUT|WITHDR|DISQ|DNS/.test(ty) || OUT.test(label);
    const pos = (!out && st.position && parseInt(String(st.position.displayName).replace('T', ''), 10)) || null;
    return {
      id: String(x.id), name: (x.athlete && x.athlete.displayName) || (x.team && x.team.displayName) || '?',
      members: x.roster && x.roster.length ? x.roster.map((r) => String(r.playerId || (r.athlete && r.athlete.id))) : [String(x.id)],
      pos, tie: !!(pos && st.position.isTie), out: out ? (OUT.test(label) ? label : 'CUT') : '',
      par: (x.score && x.score.displayValue) || (typeof x.score === 'string' ? x.score : ''),
      rounds: ls.filter((l) => l.value).map((l) => l.displayValue), round: st.period || 0, thru: st.thru || 0, start: st.startHole || 1,
      tee: tee[st.period || 1] || null, tee1: tee[1] || null, order: x.sortOrder ?? 999,
    };
  }).sort((a, b) => a.order - b.order);
  return {
    id: String(e.id), name: e.name, state: (e.status && e.status.type && e.status.type.state) || 'pre', period: (c.status && c.status.period) || 0,
    major: !!t.major, hasCut: (t.cutRound ?? 2) > 0, starts, golfers,
  };
}

// ---------- One tournament ----------
export const lockAt = (ev, rules = RULES) => (ev.firstTee ? ev.firstTee - rules.lockHours * 3600e3 : null);
// The player in last place collects everyone's picks, so has until the first tee shot.
export const deadlineFor = (ev, pid, rules = RULES) => (ev.lastPlace && ev.lastPlace === pid ? ev.firstTee || null : lockAt(ev, rules));

// Mulligan price at a given moment: 1 before round 2, 2 before round 3, 3 before round 4, then closed.
export function mulliganWindow(ev, at) {
  const s = ev.starts || {};
  if (ev.firstTee && at < ev.firstTee) return { open: false, why: 'Mulligans open at the first tee shot.' };
  for (const [cost, r] of [[1, 2], [2, 3], [3, 4]]) if (!s[r] || at < s[r]) return { open: true, cost, before: r, closes: s[r] || null };
  return { open: false, why: 'Round 4 has started. No more mulligans this week.' };
}
// Golden Hammer: up to the golfer's tee shot on hole 10 on Saturday (round 3).
export function hammerOpen(g, ev, at) {
  if (ev.starts && ev.starts[4] && at >= ev.starts[4]) return false;
  if (!g || g.round < 3) return true;
  if (g.round > 3) return false;
  if (g.tee && at < g.tee) return true;
  return g.start === 10 ? false : g.thru < 9;
}
// No picks in on time: the last five golfers to tee off in round 1.
export const lastFiveOff = (board, rules = RULES) => board.golfers.map((g, i) => ({ g, i })).filter((x) => x.g.tee1)
  .sort((a, b) => b.g.tee1 - a.g.tee1 || b.i - a.i).slice(0, rules.picks).map((x) => x.g.id);
const usedIds = (ids, byId) => ids.flatMap((id) => (byId[id] && byId[id].members) || [id]);

// Points for one golfer.
export function golferPoints({ pos, major, hio, dd, hammer, rank }, rules = RULES) {
  if (!pos || pos > rules.place.length) return { place: 0, rank: 0, total: 0 };
  const base = rules.place[pos - 1];
  let place = base * (major ? rules.majorX : 1) * (hio ? rules.hioX : 1);
  if (dd) place += base; // a double down adds one normal week's points, even in a major or on a hole in one
  if (hammer) place *= rules.hammerX; // league rule: the Golden Hammer never multiplies odds-rank points
  return { place, rank: rank || 0, total: place + (rank || 0) };
}

/* ev: { major, firstTee, starts:{2,3,4}, lastPlace, ranks:{id:rank}, noCut? }
   picks: { pid: { golfers:[ids] } }   moves: [{ id, pid, type:'swap'|'double'|'hammer', out, in, golfer, at, late? }]
   before: { pid: { used:[athlete ids from the last two weeks], mull: left, hammer: still available } } */
export function scoreEvent({ ev, board, picks, moves = [], before = {}, pids, now = Date.now() }, rules = RULES) {
  const list = board ? board.golfers : [], byId = Object.fromEntries(list.map((g) => [g.id, g]));
  const ranks = ev.ranks || {}, field = list.length > 0, started = field && board.state !== 'pre', major = !!ev.major, P = {};
  for (const pid of pids) {
    const b = before[pid] || {}, d = deadlineFor(ev, pid, rules), used = new Set(b.used || []);
    let ids = picks[pid] && picks[pid].golfers, auto = !!(picks[pid] && picks[pid].auto);
    if (!(ids && ids.length) && d && now >= d && field) { ids = lastFiveOff(board, rules); auto = true; }
    P[pid] = {
      pid, auto, submitted: !!(ids && ids.length), mullUsed: 0, mullLeft: b.mull ?? rules.mulligans, hammer: null, hammerLeft: b.hammer !== false, swaps: 0, moves: [],
      slots: (ids || []).map((id) => ({ orig: id, id, legal: !usedIds([id], byId).some((m) => used.has(m)), history: [id] })), dd: new Set(), used,
    };
  }
  // Hole in one: the only player to submit that golfer. An illegal pick doesn't block someone else's.
  const count = {}, hio = {}, hammered = {};
  for (const p of Object.values(P)) for (const s of p.slots) if (s.legal) (count[s.orig] ||= []).push(p.pid);
  for (const [id, who] of Object.entries(count)) if (who.length === 1) hio[id] = who[0];
  const ctx = { ev, byId, hio, hammered, major };
  for (const m of moves.slice().sort((a, b) => a.at - b.at || String(a.id).localeCompare(String(b.id)))) {
    const p = P[m.pid]; if (!p) continue;
    const r = checkMove(m, { ...ctx, p }, rules);
    p.moves.push({ ...m, ok: !r.why, why: r.why || '', cost: r.why ? 0 : r.cost });
    if (r.why) continue;
    p.mullUsed += r.cost; p.mullLeft -= r.cost;
    if (m.type === 'swap') { const s = p.slots.find((x) => x.id === m.out); s.id = m.in; s.history.push(m.in); s.legal = true; p.swaps++; }
    if (m.type === 'double') p.dd.add(m.golfer);
    if (m.type === 'hammer') { p.hammer = m.golfer; p.hammerLeft = false; hammered[m.golfer] = m.pid; }
  }
  const noCut = ev.noCut ?? !!(board && !board.hasCut), half = Math.floor(list.length / 2), final = !!(board && board.state === 'post');
  for (const p of Object.values(P)) {
    p.pts = 0; p.cuts = 0; p.maybeCuts = 0;
    for (const s of p.slots) {
      const g = byId[s.id], own = s.id === s.orig;
      const belowHalf = !!(g && noCut && started && g.pos > half);
      s.hio = own && hio[s.id] === p.pid; s.dd = p.dd.has(s.id); s.gh = p.hammer === s.id;
      s.name = g ? g.name : s.id; s.rank = ranks[s.id] || null; s.pos = g ? g.pos : null;
      // Missed cut: illegal pick, withdrew before teeing off (no longer in the field), cut/WD/DQ, or bottom half of a no-cut event.
      s.cut = !s.legal || (started && !g) || !!(g && g.out) || (belowHalf && final);
      s.maybeCut = belowHalf && !final;
      const pt = golferPoints({ pos: s.cut ? null : s.pos, major, hio: s.hio, dd: s.dd, hammer: s.gh, rank: own || rules.swapRankPoints ? s.rank : 0 }, rules);
      s.placePts = pt.place; s.rankPts = pt.rank; s.pts = pt.total;
      p.pts += s.pts; if (s.cut) p.cuts++; if (s.maybeCut) p.maybeCuts++;
    }
    p.tab = p.cuts * rules.cutCost;
    p.usedNow = [...new Set(usedIds(p.slots.flatMap((s) => s.history), byId))];
  }
  return { players: P, hio, hammered, noCut, final };
}

// Why a move isn't allowed, or what it costs. Used for the buttons on the phone and again when scoring, so a bad move never counts.
export function checkMove(m, { p, ev, byId, hio, hammered, major }, rules = RULES) {
  const inLineup = (id) => p.slots.some((s) => s.id === id);
  if (m.type === 'hammer') {
    if (major) return { why: "The Golden Hammer can't be used in a major." };
    if (!p.hammerLeft) return { why: 'Golden Hammer already used this season.' };
    if (!inLineup(m.golfer)) return { why: 'That golfer is not in your lineup.' };
    if (hammered[m.golfer]) return { why: 'Someone else already put a Golden Hammer on this golfer.' };
    if (ev.firstTee && m.at < ev.firstTee) return { why: 'The Golden Hammer opens at the first tee shot.' };
    if (m.late ?? !hammerOpen(byId[m.golfer], ev, m.at)) return { why: 'Too late: this golfer has teed off on hole 10 on Saturday.' };
    return { cost: 0 };
  }
  const w = mulliganWindow(ev, m.at);
  if (!w.open) return { why: w.why };
  if (p.mullLeft < w.cost) return { why: `That costs ${w.cost} mulligan${w.cost > 1 ? 's' : ''} and you have ${p.mullLeft}.` };
  if (m.type === 'double') {
    if (!inLineup(m.golfer)) return { why: 'That golfer is not in your lineup.' };
    if (p.dd.has(m.golfer)) return { why: 'Already doubled this week.' };
    return { cost: w.cost };
  }
  if (m.type === 'swap') {
    if (!inLineup(m.out)) return { why: 'That golfer is not in your lineup.' };
    if (!byId[m.in]) return { why: 'That golfer is not in the field.' };
    if (inLineup(m.in)) return { why: 'Already in your lineup.' };
    if (major && p.swaps >= rules.majorSwaps) return { why: 'Only one swap is allowed in a major.' };
    if (hio[m.in] && hio[m.in] !== p.pid) return { why: 'Hole in one: another player is the only one who submitted him.' };
    if (byId[m.in].members.some((x) => p.used.has(x))) return { why: 'You used him in the last 2 weeks.' };
    return { cost: w.cost };
  }
  return { why: 'Unknown move.' };
}

// What gets stored on the tournament once the week is final.
export const summarize = (result) => Object.fromEntries(Object.values(result.players).map((p) => [p.pid, {
  pts: p.pts, tab: p.tab, mull: p.mullUsed, hammer: p.hammer || null, auto: p.auto, used: p.usedNow,
  slots: p.slots.map((s) => ({ id: s.id, name: s.name, orig: s.orig, pos: s.pos || null, cut: !!s.cut, hio: !!s.hio, dd: !!s.dd, gh: !!s.gh, legal: s.legal, rank: s.rankPts, pts: s.pts })),
}]));

// ---------- Season ----------
// events: tournaments in date order, each { id, summary?, adjust?: { pid: { pts, tab, mull } } }. adjust = commissioner corrections.
export function seasonTotals(events, players, rules = RULES) {
  const T = Object.fromEntries(players.map((p) => [p.id, { pid: p.id, name: p.name, pts: 0, tab: 0, mull: rules.mulligans + (p.bonus || 0), hammer: true, weeks: [] }]));
  for (const ev of events) for (const [pid, s] of Object.entries(ev.summary || {})) {
    const t = T[pid], a = (ev.adjust && ev.adjust[pid]) || {}; if (!t) continue;
    const pts = s.pts + (a.pts || 0), tab = s.tab + (a.tab || 0);
    t.pts += pts; t.tab += tab; t.mull -= s.mull - (a.mull || 0); if (s.hammer) t.hammer = false;
    t.weeks.push({ ev: ev.id, pts, tab });
  }
  return T;
}
export function rankRows(totals) {
  const rows = Object.values(totals).sort((a, b) => b.pts - a.pts || a.name.localeCompare(b.name));
  rows.forEach((r, i) => { r.rank = i && rows[i - 1].pts === r.pts ? rows[i - 1].rank : i + 1; });
  return rows;
}
// Who collects the picks: last place. A tie goes to whoever was in last before.
export function lastPlace(events, players, rules = RULES) {
  const done = events.filter((e) => e.summary); let tied = null;
  for (let n = done.length; n > 0; n--) {
    const rows = Object.values(seasonTotals(done.slice(0, n), players, rules)).filter((r) => !tied || tied.includes(r.pid));
    const min = Math.min(...rows.map((r) => r.pts)); tied = rows.filter((r) => r.pts === min).map((r) => r.pid);
    if (tied.length === 1) break;
  }
  return tied ? tied[0] : null;
}
// Who each player can't pick this week, and what's left in the bag. prior = the season's earlier tournaments, in order.
export function beforeEvent(prior, players, rules = RULES) {
  const T = seasonTotals(prior, players, rules), recent = prior.slice(-rules.cooldownWeeks);
  return Object.fromEntries(players.map((p) => [p.id, { used: [...new Set(recent.flatMap((e) => (e.summary && e.summary[p.id] && e.summary[p.id].used) || []))], mull: T[p.id].mull, hammer: T[p.id].hammer }]));
}
// Pot split. Tied places share their combined money.
export function payouts(rows, pot, rules = RULES) {
  const out = {}; let i = 0;
  while (i < rows.length && i < rules.payout.length) {
    const tied = rows.filter((r) => r.pts === rows[i].pts), sum = tied.reduce((s, _, k) => s + (rules.payout[i + k] || 0), 0);
    tied.forEach((r) => { out[r.pid] = (pot * sum) / tied.length; }); i += tied.length;
  }
  return out;
}
