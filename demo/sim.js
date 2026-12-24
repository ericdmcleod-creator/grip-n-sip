// A made-up Phoenix Open played on the real screens. Scores are random; the other 17 lineups and their moves are chosen by the computer. Nothing is saved.
import { startApp } from '../web/app.js';
import * as E from '../web/engine.js';
import { D } from './data.js';
const M = 6e4, H = 60 * M, CT = (d, h, m = 0) => Date.parse(`2027-02-${d}T00:00Z`) + (h + 6) * H + m * M; // Houston time
export const STAGES = [['Wed', 'Before picks lock', CT(10, 12)], ['Thu night', 'After round 1', CT(11, 21)], ['Fri night', 'After the cut', CT(12, 21)], ['Sat noon', 'Leaders not off yet', CT(13, 12)], ['Sat 3:30', 'Leaders on the front nine', CT(13, 15, 30)], ['Sat night', 'After round 3', CT(13, 21)], ['Sun', 'Final', CT(14, 21)]];
const ME = 'eric-mcleod', PAR = [4, 4, 5, 3, 4, 4, 3, 4, 4, 4, 4, 3, 5, 4, 5, 3, 4, 4], PACE = 14.2 * M;
const START = { 1: CT(11, 8, 30), 2: CT(12, 8, 30), 3: CT(13, 9), 4: CT(14, 9) };
const TOP = ['Scottie Scheffler', 'Rory McIlroy', 'Tommy Fleetwood', 'Xander Schauffele', 'Collin Morikawa', 'Ludvig Åberg', 'Cameron Young', 'Matt Fitzpatrick', 'Hideki Matsuyama', 'Si Woo Kim', 'Sam Burns', 'Viktor Hovland', 'Chris Gotterup', 'Russell Henley', 'Justin Thomas', 'Ben Griffin', 'Robert MacIntyre', 'Min Woo Lee', 'J.J. Spaun', 'Wyndham Clark', 'Akshay Bhatia', 'Patrick Cantlay', 'Jordan Spieth', 'Sepp Straka', 'Maverick McNealy', 'Harris English', 'Kurt Kitayama', 'Jake Knapp', 'Jacob Bridgeman', 'Ryan Gerard'];
const LIV = /Rahm|DeChambeau|Hatton|Niemann|Reed|Cameron Smith/;
const seq = [...TOP, ...D.field.map((g) => g.name).filter((n) => !TOP.includes(n) && !LIV.test(n))], idOf = (n) => D.field.find((g) => g.name === n).id;
const price = (i) => [350, 900, 1400, 1600, 1800, 2000, 2200, 2500, 2500, 2800, 3000, 3000, 3500, 3500, 4000, 4000, 4000, 4500, 4500, 5000, 5000, 5000, 5500, 5500, 6000, 6000, 6500, 7000, 7000, 8000][i] || (i < 45 ? 9000 + Math.floor((i - 30) / 3) * 1000 : i < 65 ? 15000 + Math.floor((i - 45) / 5) * 2500 : 30000 + Math.floor((i - 65) / 8) * 10000);
const RANKTEXT = seq.slice(0, 70).map((n, i) => `${i + 1}. ${n} +${price(i)}`).join('\n');

function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// ---------- Tournament: every hole for every golfer, then the leaderboard at any moment ----------
export function makeTournament(seed) {
  const r = rng(seed), G = seq.map((name, i) => ({ id: idOf(name), name, i, skill: 0.075 * Math.exp(-i / 22) - 0.022 + (r() - 0.5) * 0.05, rounds: [], tees: [] }));
  const play = (g) => { const form = (r() - 0.5) * 0.07; return PAR.map((p) => { const x = r(), b = 0.2 + g.skill + form + (p === 5 ? 0.18 : p === 3 ? -0.06 : 0), bog = 0.155 - g.skill - form; return x < 0.008 + (p === 5 ? 0.015 : 0) ? -2 : x < b ? -1 : x > 1 - 0.018 ? 2 : x > 1 - 0.018 - bog ? 1 : 0; }); };
  const sum = (a) => a.reduce((x, y) => x + y, 0), tot = (g, n) => sum(g.rounds.slice(0, n).map(sum));
  const groups = []; const mix = G.slice().sort(() => r() - 0.5); for (let i = 0; i < mix.length; i += 3) groups.push(mix.slice(i, i + 3));
  groups.forEach((gr, k) => { const half = Math.ceil(groups.length / 2), am = k < half, slot = Math.floor((am ? k : k - half) / 2) * 11 * M, start = k % 2 ? 10 : 1;
    gr.forEach((g) => { g.tees[0] = START[1] + (am ? 0 : 270 * M) + slot; g.tees[1] = START[2] + (am ? 270 * M : 0) + slot; g.start = [start, start === 1 ? 10 : 1, 1, 1]; g.rounds[0] = play(g); g.rounds[1] = play(g); }); });
  const line = G.map((g) => tot(g, 2)).sort((a, b) => a - b)[64]; let left = G.filter((g) => (g.made = tot(g, 2) <= line));
  for (const n of [2, 3]) { left.sort((a, b) => tot(b, n) - tot(a, n) || b.i - a.i).forEach((g, k) => { g.tees[n] = START[n + 1] + Math.floor(k / 2) * 9 * M; }); left.forEach((g) => { g.rounds[n] = play(g); }); }
  const low = Math.min(...left.map((g) => tot(g, 4))), tied = left.filter((g) => tot(g, 4) === low), champ = tied[Math.floor(r() * tied.length)], cache = {};
  function board(t) {
    if (cache[t]) return cache[t];
    const round = t < START[2] ? 1 : t < START[3] ? 2 : t < START[4] ? 3 : 4, over = t >= START[4] + 13 * H - 60 * M, cutDone = t >= START[2] + 11 * H;
    const golfers = G.map((g) => {
      const out = cutDone && !g.made, n = out ? 2 : round, tee = g.tees[n - 1], thru = t < tee ? 0 : Math.min(18, Math.floor((t - tee) / PACE)), s = g.start[n - 1];
      const now = g.rounds[n - 1].slice(s - 1).concat(g.rounds[n - 1].slice(0, s - 1)).slice(0, thru), par = tot(g, n - 1) + sum(now), began = n > 1 || thru > 0;
      return { id: g.id, name: g.name, members: [g.id], out: out ? 'CUT' : '', score: par, began, par: began ? (par ? (par > 0 ? '+' : '') + par : 'E') : '', rounds: [], round: n, thru, start: s, tee, tee1: g.tees[0], order: g.i };
    });
    const inn = golfers.filter((g) => g.began && !g.out);
    for (const g of golfers) { g.pos = g.out || !g.began ? null : 1 + inn.filter((x) => x.score < g.score).length; g.tie = !!g.pos && inn.filter((x) => x.score === g.score).length > 1; }
    if (over && tied.length > 1) for (const g of golfers) if (g.pos === 1) { if (g.id === champ.id) g.tie = false; else { g.pos = 2; g.tie = tied.length > 2; } } // playoff
    golfers.sort((a, b) => (a.pos || 999) - (b.pos || 999) || a.score - b.score || a.order - b.order); golfers.forEach((g, i) => { g.order = i; });
    return (cache[t] = { id: 'sim', name: 'Phoenix Open', state: t < START[1] ? 'pre' : over ? 'post' : 'in', period: round, major: false, hasCut: true, starts: {}, golfers });
  }
  return { board };
}
// ---------- The other 17 ----------
const others = D.roster.map((p) => p.id).filter((p) => p !== ME);
export function pickForOthers(seed) {
  const r = rng(seed ^ 0x51ed), out = {}, from = (a, b) => idOf(seq[a + Math.floor(r() * (b - a))]);
  for (const p of others) { const s = new Set(); for (const [a, b] of [[0, 8], [4, 22], [10, 35], [25, 60], [20, 80]]) { let g; do g = from(a, b); while (s.has(g)); s.add(g); } out[p] = { golfers: [...s] }; }
  return out;
}
const RANKS = E.parseRanks(RANKTEXT, D.field).ranks, EV = { major: false, firstTee: START[1], starts: { 2: START[2], 3: START[3], 4: START[4] }, ranks: RANKS };
const pids = D.roster.map((p) => p.id), before = Object.fromEntries(pids.map((p) => [p, { used: [], mull: 10, hammer: true }]));
export const score = (T, picks, moves, t) => E.scoreEvent({ ev: EV, board: T.board(t), picks, moves, before, pids, now: t });
// Each one looks at the board at a few points in the week and decides like a person would, working around your picks and moves.
export function movesForOthers(seed, T, picks, mine) {
  const r = rng(seed ^ 0x7a3b), out = [];
  const add = (m, t) => { m.id = `o${out.length}`; m.at = t; const res = score(T, picks, [...mine.filter((x) => x.at <= t), ...out, m], t).players[m.pid].moves.at(-1); if (res.ok) { m.late = false; out.push(m); } };
  for (const [t0, swap, dbl, ham] of [[CT(11, 20), 0.1, 0.12, 0], [CT(12, 20), 0.4, 0.2, 0.05], [CT(13, 11), 0, 0.1, 0.08], [CT(13, 14, 45), 0, 0, 0.12], [CT(13, 20), 0.25, 0.3, 0]]) {
    others.forEach((pid, k) => {
      const t = t0 + k * 2 * M, x = [r(), r(), r(), r()], res = score(T, picks, [...mine.filter((m) => m.at <= t), ...out], t), p = res.players[pid], b = T.board(t), best = p.slots.filter((s) => s.pos).sort((a, c) => a.pos - c.pos)[0], bad = p.slots.find((s) => s.cut) || p.slots.slice().sort((a, c) => (c.pos || 0) - (a.pos || 0))[0];
      if (x[0] < swap && (bad.cut || bad.pos > 30)) { const free = b.golfers.filter((g) => g.pos <= 8 && !p.slots.some((s) => s.id === g.id) && !res.hio[g.id]); if (free.length) add({ pid, type: 'swap', out: bad.id, in: free[Math.floor(x[3] * free.length)].id }, t); }
      if (best && best.pos <= 6 && x[1] < dbl) add({ pid, type: 'double', golfer: best.id }, t + 30e3);
      if (best && best.pos <= 5 && x[2] < ham && E.hammerOpen(b.golfers.find((g) => g.id === best.id), EV, t + 45e3)) add({ pid, type: 'hammer', golfer: best.id }, t + 45e3);
    });
  }
  return out;
}

if (typeof document !== 'undefined') {
  let stage = 0, seed = (Math.random() * 1e9) | 0, T = makeTournament(seed), theirs = pickForOthers(seed), minePicks = null, myMoves = [], ai = null, events;
  const W = {}, on = (k, cb) => { (W[k] ||= new Set()).add(cb); return () => W[k].delete(cb); }, fire = (k) => [...(W[k] || [])].forEach((f) => f()), now = () => STAGES[stage][2];
  const fresh = () => { events = [{ id: 'sim', season: 2027, name: 'Phoenix Open', short: 'Phoenix Open', start: '2027-02-11', major: false, on: true, teeSet: true, status: 'upcoming', firstTee: START[1], starts: EV.starts, rankText: RANKTEXT }]; }; fresh();
  const roster = D.roster.map((p) => ({ ...p, bonus: 0 })), user = { playerId: ME, name: 'Eric McLeod', email: 'eric (simulation)', status: 'approved', role: 'admin', notify: { lock: true, moves: true, final: true } };
  const picks = () => ({ ...theirs, ...(minePicks ? { [ME]: minePicks } : {}) }), moves = () => { ai ||= movesForOthers(seed, T, picks(), myMoves); return [...ai, ...myMoves].filter((m) => m.at <= now()); };
  const w = (k, get) => (...a) => { const cb = a.find((x) => typeof x === 'function'), f = () => cb(structuredClone(get())); queueMicrotask(f); return on(k, f); };
  const store = {
    getUser: async () => user, getAdmin: async () => ({ uid: 'sim' }), watchUser: w('user', () => user), updateUser: async (_, p) => Object.assign(user, p), listUsers: async () => [{ uid: 'sim', ...user }], listClaims: async () => new Set(),
    watchPlayers: w('players', () => roster), watchEvents: w('events', () => events), watchPicks: w('picks', () => (now() >= START[1] ? picks() : minePicks ? { [ME]: minePicks } : {})), watchMoves: w('moves', moves), watchSubmitted: w('picks', () => new Set(Object.keys(picks()))),
    getBoard: async () => null, saveBoard: async () => {}, addPushToken: async () => {}, removeUser: async () => {},
    async savePicks(e, pid, uid, golfers, names) { if (pid === ME) minePicks = { golfers, names }; else theirs[pid] = { golfers, names }; ai = null; fire('picks'); },
    async addMove(e, m) { myMoves.push({ id: 'me' + myMoves.length, ...m, at: now() + myMoves.length * 1000 - 60e3 }); ai = null; fire('moves'); },
    async deleteMove(e, id) { myMoves = myMoves.filter((m) => m.id !== id); if (ai) ai = ai.filter((m) => m.id !== id); fire('moves'); },
    async updateEvent(id, p) { Object.assign(events[0], p); fire('events'); }, async saveEvent(id, p) { return this.updateEvent(id, p); }, async savePlayer(p) { Object.assign(roster.find((y) => y.id === p.id) || {}, p); fire('players'); },
  };
  const app = startApp({ store, FBX: null, NATIVE: false, now, onUser: (cb) => cb({ uid: 'sim', email: 'sim' }), api: { schedule: async () => [], signOut: async () => {}, leaderboard: async () => ({ demo: T.board(now()) }) } });
  const el = document.getElementById('demo');
  const bar = () => { el.innerHTML = `<span><b>${STAGES[stage][1]}.</b> Made-up scores, Houston time</span><div>${STAGES.map((s, i) => `<button class="${i === stage ? 'on' : ''}" aria-pressed="${i === stage}" data-stage="${i}">${s[0]}</button>`).join('')}<button data-new="1">Start over</button></div>`; };
  const go = () => { bar(); app.S.picks = {}; app.S.moves = []; app.S.draft = null; app.S.sheet = null; app.S.q = ''; fire('events'); fire('picks'); fire('moves'); app.refresh(); };
  el.addEventListener('click', (x) => {
    const b = x.target.closest('button'); if (!b) return;
    if (b.dataset.new) { seed = (Math.random() * 1e9) | 0; T = makeTournament(seed); theirs = pickForOthers(seed); minePicks = null; myMoves = []; ai = null; stage = 0; fresh(); app.S.tab = 'picks'; app.S.open = null; return go(); }
    stage = +b.dataset.stage; if (now() < START[1]) myMoves = []; else myMoves = myMoves.filter((m) => m.at <= now()); ai = null; if (events[0].status === 'final' && stage < 6) fresh(); go();
  });
  app.S.tab = 'picks'; bar(); window.sim = { app, state: () => ({ picks: picks(), moves: moves(), T, now: now() }) };
}
