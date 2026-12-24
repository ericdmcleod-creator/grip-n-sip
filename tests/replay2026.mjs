// Replays every 2026 week through the app's scoring engine, using the league's picks and ESPN's official results, and compares with the sheet.
import { readFileSync } from 'node:fs';
import * as E from '../web/engine.js';
const sheet = JSON.parse(readFileSync(new URL('./sheet2026.json', import.meta.url)));
const tops = Object.fromEntries(readFileSync(new URL('./top10-2026.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => { const [t, n, s] = l.split('|'); return [t, { n: +n, g: s.split(', ').map((x) => { const m = x.match(/^(T?)(\d+) (.*)$/); return { pos: +m[2], tie: !!m[1], name: m[3] }; }) }]; }));
const MAJ = new Set(['Masters', 'PGA', 'US Open', 'The Open']), NOCUT = new Set();
// Sheet spellings the matcher can't be expected to guess.
const FIX = { 'h matuyama': 'Hideki Matsuyama', 'n echavaria': 'Nico Echavarria', 'j bridgman': 'Jacob Bridgeman', 'tommy fleewtood': 'Tommy Fleetwood', 'r mcilory': 'Rory McIlroy', 'mcilory': 'Rory McIlroy', 'r macintrye': 'Robert MacIntyre', 'b macintyre': 'Robert MacIntyre', 'alex fiztpatrick': 'Alex Fitzpatrick', 'mav mcnealy': 'Maverick McNealy', 'pi coody': 'Pierceson Coody', 'mw lee': 'Min Woo Lee', 'sw kim': 'Si Woo Kim', 'sh kim': 'S.H. Kim', 'k knapp': 'Jake Knapp', 'r gerrard': 'Ryan Gerard', 'dan berger': 'Daniel Berger', 'a noren': 'Alex Noren', 'fox': 'Ryan Fox', 'r neergaard petersen': 'Rasmus Neergaard-Petersen', 'j skov olesen r neergaard petersen': '' };
const typo = (x) => x.replace(/mcilory/g, 'mcilroy').replace(/macintrye/g, 'macintyre');
const clean = (n) => FIX[E.norm(n)] || n.trim();
let same = 0, total = 0, tabs = 0; const diffs = [];
export const weeks = [];
for (const wk of sheet) {
  const T = tops[wk.tab], major = MAJ.has(wk.tab), teams = wk.tab === 'Zurich';
  const golfers = T.g.map((g, i) => ({ id: 'g' + i, members: ['g' + i], round: 4, thru: 18, start: 1, ...g }));
  const outs = new Set(); for (const p of wk.players) for (const g of p.g) if (/^(CUT|WD|DNP|DNS)$/.test(String(g.fin).trim())) { const x = teams ? g.n : g.n.split('/').at(-1).trim(); outs.add(E.norm(clean(x))); }
  const idOf = (n) => { const c = clean(n); const m = E.matchName(c, golfers); if (m) return m.id; const id = 'x:' + E.norm(c); if (!golfers.find((g) => g.id === id)) golfers.push({ id, name: c, members: [id], ...(outs.has(E.norm(c)) ? { pos: null, out: 'CUT' } : { pos: 50, tie: true }), round: 4, thru: 18, start: 1 }); return id; };
  const picks = {}, moves = [], ranks = {}, pids = wk.players.map((p) => p.name); let t = 0;
  for (const p of wk.players) {
    const ids = [];
    for (const g of p.g) {
      if (!g.n || g.n === '-') continue;
      let [a, b] = teams ? [g.n, null] : g.n.split('/').map((x) => x.trim());
      if (/SWAP: D Berger/.test(p.notes) && a === 'K Knapp') { b = 'Daniel Berger'; a = 'Jake Knapp'; } // swap recorded only in the notes
      if (/SWAP: C Young/.test(p.notes) && a === 'T Hoge') b = 'Cameron Young';
      const id = idOf(a); ids.push(id);
      if (b) moves.push({ id: ++t, pid: p.name, type: 'swap', out: id, in: idOf(b), at: 100 + t });
      if (g.rank) ranks[b ? idOf(b) : id] ??= +g.rank;
      const cur = b ? idOf(b) : id, last = E.norm((b || a).split('/')[0]).split(' ').at(-1);
      const dbl = (p.notes.match(/double:?[^;]*/gi) || []).join(',').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
      if (new RegExp(`\\b${typo(last)}\\b`).test(typo(dbl).replace(/sw kim/g, last === 'im' ? '' : 'sw kim')) || (/double\s*$/i.test(p.notes) && b)) moves.push({ id: ++t, pid: p.name, type: 'double', golfer: cur, at: 1000 + t });
      p.cur = [...(p.cur || []), { cur, row: g }];
    }
    picks[p.name] = { golfers: ids };
    // Golden Hammer weeks are only visible in the sheet's formula: (points*3)
    const m = p.f.match(/\((?:(\d+)\*3|3\*(\d+))\)/);
    if (m) { const want = +(m[1] || m[2]), before = moves.length; p.gh = want; }
  }
  const ev = { major, firstTee: 1, starts: {}, ranks, noCut: false }, board = { state: 'post', hasCut: true, golfers };
  const before = Object.fromEntries(pids.map((x) => [x, { mull: 99, hammer: true }]));
  let r = E.scoreEvent({ ev, board, picks, moves, before, pids, now: 5e3 });
  for (const p of wk.players) if (p.gh) { const s = r.players[p.name].slots.find((x) => x.placePts === p.gh); if (s) moves.push({ id: ++t, pid: p.name, type: 'hammer', golfer: s.id, at: 3000 + t, late: false }); else diffs.push(`${wk.tab} ${p.name}: hammer on ${p.gh} pts not found`); }
  r = E.scoreEvent({ ev, board, picks, moves, before, pids, now: 5e3 });
  weeks.push({ tab: wk.tab, major, result: r, sheet: wk, golfers });
  for (const p of wk.players) {
    total++; const e = r.players[p.name]; if (e.tab === p.cost) tabs++;
    if (e.pts === p.pts) same++; else diffs.push(`${wk.tab} | ${p.name}: sheet ${p.pts}, app ${e.pts} | ${p.f} | ${e.slots.filter((s) => s.pts).map((s) => `${s.name} ${s.pos}${s.hio ? ' HIO' : ''}${s.dd ? ' DD' : ''}${s.gh ? ' GH' : ''}=${s.placePts}+${s.rankPts}`).join(', ')}${e.moves.filter((m) => !m.ok).map((m) => ` !${m.type}:${m.why}`).join('')}`);
  }
}
if (process.argv[1].endsWith('replay2026.mjs')) {
  console.log(`${same} of ${total} player-weeks match on points, ${tabs} on money`); console.log(diffs.join('\n'));
  if (same < 417) process.exit(1);
}
