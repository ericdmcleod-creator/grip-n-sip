// Demo data: 2026 weeks replayed through the engine, plus The Open round by round.
import { readFileSync, writeFileSync } from 'node:fs';
import * as E from '../web/engine.js';
import { weeks } from '../tests/replay2026.mjs';
const fix = (n) => ({ 'Eric Mcleod': 'Eric McLeod', 'Joesph Stegeman': 'Joseph Stegeman', Zimmerman: 'Craig Zimmerman' }[n] || n), pid = (n) => E.norm(fix(n)).replace(/ /g, '-');
const T0 = Date.parse('2026-07-16T00:00Z');
const field = readFileSync(new URL('./open.txt', import.meta.url), 'utf8').trim().split('\n').map((l) => { const [id, name, st, r] = l.split(';'); return { id, name, cut: st === 'C', r: r.split(' ').map((x) => { const [par, pos, tee] = x.split('/').map(Number); return { par, pos, tee: T0 + tee * 6e4 }; }) }; });
const starts = ['2026-02-05', '2026-02-12', '2026-02-19', '2026-02-26', '2026-03-05', '2026-03-12', '2026-03-19', '2026-03-26', '2026-04-02', '2026-04-09', '2026-04-16', '2026-04-23', '2026-04-30', '2026-05-07', '2026-05-14', '2026-05-21', '2026-05-28', '2026-06-04', '2026-06-11', '2026-06-18', '2026-06-25', '2026-07-02', '2026-07-09', '2026-07-16'];
const BONUS = { 'eric-mcleod': 1, 'eric-weller': 3, 'andrew-richardson': 4, 'michael-ruiz': 1, 'joshua-gast': 2, 'brooks-boswell': 1 };
const names = { 'The Players': 'The Players', Masters: 'The Masters', PGA: 'PGA Championship', 'US Open': 'U.S. Open', Houston: 'Houston Open', Canadian: 'Canadian Open', Scottish: 'Scottish Open' };
const openId = (name) => { const g = E.matchName(name, field); return g ? g.id : 'n:' + E.norm(name); };
const events = weeks.map((w, i) => {
  const base = { id: 'w' + (i + 1), season: 2026, name: w.tab, short: names[w.tab] || w.tab, start: starts[i], major: w.major, on: true, teeSet: true, firstTee: Date.parse(starts[i] + 'T12:00Z') };
  if (w.tab === 'The Open') return { ...base, status: 'upcoming', firstTee: T0 + 335 * 6e4, starts: { 2: T0 + 1775 * 6e4, 3: T0 + 3370 * 6e4, 4: T0 + 4720 * 6e4 } };
  const s = E.summarize(w.result), summary = {}, adjust = {};
  for (const p of w.sheet.players) { const x = s[p.name], id = pid(p.name);
    summary[id] = { ...x, mull: p.mull, hammer: x.hammer ? 'used' : null, used: x.slots.flatMap((q) => [q.id, q.orig]).map((g) => openId((w.golfers.find((y) => y.id === g) || {}).name || g)), slots: x.slots };
    if (x.pts !== p.pts || x.tab !== p.cost) adjust[id] = { pts: p.pts - x.pts, tab: p.cost - x.tab, why: 'Set to match the 2026 spreadsheet.' }; }
  return { ...base, status: 'final', summary, adjust };
});
const open = weeks.at(-1), picks = {}, moves = [], ranks = [];
for (const p of open.sheet.players) {
  const id = pid(p.name), r = open.result.players[p.name], nm = (g) => (open.golfers.find((y) => y.id === g) || {}).name;
  if (r.slots.length) picks[id] = { golfers: r.slots.map((s) => openId(nm(s.orig))) };
  const n = (d) => Number((p.notes.match(new RegExp(d + ' \\((\\d)')) || [])[1] || 0), slots = [...Array(n('TH')).fill(1200), ...Array(n('F')).fill(2900), ...Array(n('S')).fill(4400)];
  let ms = r.moves.map((m) => ({ type: m.type, ...(m.type === 'swap' ? { out: openId(nm(m.out)), in: openId(nm(m.in)) } : { golfer: openId(nm(m.golfer)) }) }));
  if (id === 'eric-mcleod') ms = [ms.find((m) => m.type === 'double' && m.golfer === '9478'), ...ms.filter((m) => m.golfer !== '9478')];
  ms.forEach((m, i) => moves.push({ id: `${id}-${i}`, pid: id, ...m, at: T0 + ((slots[i] || 1200) + i * 3 + moves.length % 40) * 6e4 }));
  for (const g of p.g) if (g.rank && !g.n.includes('/')) ranks.push([+g.rank, E.matchName(g.n.replace(/^SW Kim/, 'Si Woo Kim').replace(/^MW Lee/, 'Min Woo Lee'), field)?.name]);
}
const filler = ['Rory McIlroy', 'Jon Rahm', 'Bryson DeChambeau', 'Xander Schauffele', 'Matt Fitzpatrick', 'Ludvig Åberg', 'Collin Morikawa', 'Robert MacIntyre', 'Tyrrell Hatton', 'Viktor Hovland', 'Justin Rose', 'Hideki Matsuyama', 'Shane Lowry', 'Justin Thomas', 'Jordan Spieth', 'Patrick Cantlay', 'Min Woo Lee', 'Alex Fitzpatrick', 'Chris Gotterup', 'Sepp Straka', 'Adam Scott', 'Corey Conners', 'Aaron Rai', 'J.J. Spaun', 'Brooks Koepka', 'Sungjae Im', 'Ben Griffin', 'Harris English', 'Wyndham Clark', 'Max Homa', 'Rickie Fowler', 'Jason Day'];
const rk = Object.fromEntries(ranks.filter((x) => x[1])); let n = 2; for (const f of filler) if (!Object.values(rk).includes(f)) { while (rk[n]) n++; rk[n] = f; }
const rankText = Object.entries(rk).map(([a, b]) => `${a}. ${b}`).join('\n'); events.at(-1).rankText = rankText;
const roster = open.sheet.players.map((p) => ({ id: pid(p.name), name: fix(p.name), bonus: BONUS[pid(p.name)] || 0, active: true }));
events.at(-1).lastPlace = E.lastPlace(events, roster);
const expect = Object.fromEntries(open.sheet.players.map((p) => [pid(p.name), { pts: p.pts, tab: p.cost }]));
writeFileSync(new URL('./data.js', import.meta.url), 'export const D = ' + JSON.stringify({ field, events, picks, moves, roster, expect }) + ';\n');
