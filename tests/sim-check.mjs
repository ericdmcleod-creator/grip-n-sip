// Runs 300 made-up tournaments and re-adds every score with separate arithmetic.
import { makeTournament, pickForOthers, movesForOthers, score, STAGES } from '../demo/sim.js'; import { D } from '../demo/data.js';
const PL = [30, 20, 15, 10, 8, 6, 4, 3, 2, 1], END = STAGES[6][2]; let hammers = 0, bad = 0, lateTested = 0, lateBlocked = 0, wins = [], n = 0, cuts = 0, sat = 0;
for (let s = 1; s <= 300; s++) {
  const T = makeTournament(s * 7919), picks = pickForOthers(s * 7919); picks['eric-mcleod'] = { golfers: Object.values(picks)[0].golfers.slice(0, 2).concat(D.field.filter((g) => T.board(END).golfers.some((x) => x.id === g.id)).slice(3, 6).map((g) => g.id)) };
  if (new Set(picks['eric-mcleod'].golfers).size < 5) continue; n++;
  const mv = movesForOthers(s * 7919, T, picks, []), r = score(T, picks, mv, END), b = T.board(END), by = Object.fromEntries(b.golfers.map((g) => [g.id, g])), owners = {};
  if (b.golfers.filter((g) => g.pos === 1).length !== 1) bad++; wins.push(b.golfers[0].score); cuts += b.golfers.filter((g) => !g.out).length;
  for (const p of Object.values(picks)) for (const g of p.golfers) owners[g] = (owners[g] || 0) + 1;
  const claimed = new Set();
  for (const p of Object.values(r.players)) { let tot = 0; for (const x of p.slots) { const g = by[x.id], base = g.pos && g.pos <= 10 ? PL[g.pos - 1] : 0, own = x.id === x.orig; let v = base * (own && owners[x.id] === 1 ? 2 : 1); if (p.moves.some((m) => m.type === 'double' && m.golfer === x.id)) v += base; if (p.hammer === x.id) v *= 3; if (base && own) v += x.rank || 0; tot += v; }
    if (tot !== p.pts || p.moves.some((m) => !m.ok)) bad++; if (p.hammer) { hammers++; if (claimed.has(p.hammer)) bad++; claimed.add(p.hammer); if (p.moves.find((m) => m.type === 'hammer').at > Date.parse('2027-02-13T12:00Z')) sat++; } }
  // Hammer attempts at Saturday 3:30: allowed through hole 8, refused once nine holes are done
  const t = STAGES[4][2], bt = T.board(t); for (const [pid, p] of Object.entries(picks)) for (const id of p.golfers) { const g = bt.golfers.find((x) => x.id === id); if (g.out) continue; const m = score(T, picks, [{ id: 'z', pid, type: 'hammer', golfer: id, at: t }], t).players[pid].moves[0]; lateTested++; if (m.ok !== g.thru < 9) bad++; if (!m.ok) lateBlocked++; }
}
wins.sort((a, b) => a - b); console.log({ tournaments: n, errors: bad, hammers, usedSaturday: sat, lateTested, lateBlocked, medianWin: wins[n >> 1], range: [wins[0], wins.at(-1)], avgCut: Math.round(cuts / n) });
