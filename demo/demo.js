// Runs the real screens on sample data with a clock you can move. Nothing is saved.
import { startApp } from '../web/app.js';
import { D } from './data.js';
const H = 36e5, T0 = Date.parse('2026-07-16T00:00Z');
export const STAGES = [['Wed', 'Before picks lock', T0 - 6 * H, 0], ['Thu', 'After round 1', T0 + 22 * H, 1], ['Fri', 'After round 2', T0 + 46 * H, 2], ['Sat', 'After round 3', T0 + 69.5 * H, 3], ['Sun', 'Final', T0 + 92 * H, 4]];
let stage = 0; const ME = 'eric-mcleod', mine = { picks: null, moves: [] };
export function boardAt(n) {
  const golfers = D.field.map((g) => { const r = g.r.slice(0, n), out = g.cut && n >= 2, tot = r.reduce((a, x) => a + x.par, 0), pos = !out && n ? r.at(-1).pos : null;
    return { id: g.id, name: g.name, members: [g.id], pos, out: out ? 'CUT' : '', par: n ? (tot ? (tot > 0 ? '+' : '') + tot : 'E') : '', rounds: [], round: Math.max(1, n), thru: n ? 18 : 0, start: 1, tee: (g.r[Math.max(0, n - 1)] || g.r.at(-1)).tee, tee1: g.r[0].tee, score: tot };
  }).sort((a, b) => (a.pos || 999) - (b.pos || 999) || a.score - b.score);
  for (const g of golfers) g.tie = !!g.pos && golfers.filter((x) => x.pos === g.pos).length > 1;
  return { id: 'w24', name: 'The Open', state: n === 0 ? 'pre' : n === 4 ? 'post' : 'in', period: Math.max(1, n), major: true, hasCut: true, starts: {}, golfers };
}
const W = {}; const on = (k, cb) => { (W[k] ||= new Set()).add(cb); return () => W[k].delete(cb); }, fire = (k) => (W[k] || []).forEach((f) => f());
const now = () => STAGES[stage][2], n = () => STAGES[stage][3];
const user = { playerId: ME, name: 'Eric McLeod', email: 'eric (demo)', status: 'approved', role: 'admin', notify: { lock: true, moves: true, cut: true, lead: true, final: true } };
const extra = {};
const picks = () => { const p = { ...D.picks, ...extra }; if (mine.picks) p[ME] = mine.picks; else if (!n()) delete p[ME]; return p; };
const moves = () => { const own = mine.moves.length || mine.picks; return [...D.moves.filter((m) => m.pid !== ME || (!own && n() === 4)), ...mine.moves].filter((m) => m.at <= now()); };
const w = (k, get) => (...a) => { const cb = a.find((x) => typeof x === 'function'), f = () => cb(structuredClone(get(a[0]))); queueMicrotask(f); return on(k, f); };
const store = {
  getUser: async () => user, getAdmin: async () => ({ uid: 'demo' }), watchUser: w('user', () => user), updateUser: async (_, p) => Object.assign(user, p), listUsers: async () => [{ uid: 'demo', ...user }], listClaims: async () => new Set(),
  watchPlayers: w('players', () => D.roster), watchEvents: w('events', () => D.events),
  watchPicks: w('picks', (e) => (e === 'w24' ? (n() ? picks() : mine.picks ? { [ME]: mine.picks } : {}) : {})), watchMoves: w('moves', (e) => (e === 'w24' ? moves() : [])),
  watchSubmitted: (e, cb) => { const f = () => cb(new Set(Object.keys(picks()).filter((x, i) => i % 5 !== 3 || extra[x] || x === ME))); queueMicrotask(f); return on('picks', f); },
  getBoard: async () => null, saveBoard: async () => {}, addPushToken: async () => {},
  async savePicks(e, pid, uid, golfers, names) { const p = { golfers, names, at: now() }; if (pid === ME) mine.picks = p; else extra[pid] = p; fire('picks'); },
  async addMove(e, m) { mine.moves.push({ id: 'me' + mine.moves.length, ...m, at: now() }); fire('moves'); },
  async deleteMove(e, id) { mine.moves = mine.moves.filter((m) => m.id !== id); D.moves = D.moves.filter((m) => m.id !== id); fire('moves'); },
  async updateEvent(id, p) { Object.assign(D.events.find((x) => x.id === id) || {}, p); fire('events'); }, async saveEvent(id, p) { return this.updateEvent(id, p); },
  async savePlayer(p) { const x = D.roster.find((y) => y.id === p.id); if (x) Object.assign(x, p); else D.roster.push(p); fire('players'); }, removeUser: async () => {},
};
const app = startApp({ store, FBX: null, NATIVE: false, now, onUser: (cb) => cb({ uid: 'demo', email: 'demo' }), api: { schedule: async () => [], signOut: async () => {}, leaderboard: async (id) => { if (id !== 'w24') throw new Error('no board'); return { demo: boardAt(n()) }; } } });
window.demo = app;
function bar() {
  document.getElementById('demo').innerHTML = `<span>Demo with 2026 data. Jump to:</span><div>${STAGES.map((s, i) => `<button class="${i === stage ? 'on' : ''}" aria-pressed="${i === stage}" data-stage="${i}" title="${s[1]}">${s[0]}</button>`).join('')}</div>`;
}
document.getElementById('demo').addEventListener('click', (x) => { const b = x.target.closest('[data-stage]'); if (!b) return; stage = +b.dataset.stage; bar(); app.S.draft = null; app.S.sheet = null; fire('picks'); fire('moves'); app.refresh(); });
bar();
