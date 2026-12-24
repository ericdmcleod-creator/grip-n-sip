// The Open 2026, with mulligans at the times they were used: the app must land on the sheet's totals.
import { D } from '../demo/data.js'; import * as SN from '../web/season.js'; import * as E from '../web/engine.js'; import { readFileSync } from 'node:fs';
const src = readFileSync(new URL('../demo/demo.js', import.meta.url), 'utf8').match(/export function boardAt[\s\S]*?\n}\n/)[0].replace('export ', ''); const boardAt = new Function('D', src + 'return boardAt;')(D);
const ev = D.events.at(-1), r = E.scoreEvent(SN.weekInput({ ev, events: D.events, players: D.roster, board: boardAt(4), picks: D.picks, moves: D.moves, now: Date.parse('2026-07-20') })); let bad = 0;
for (const [p, x] of Object.entries(D.expect)) { const y = r.players[p]; if (y.pts !== x.pts || y.tab !== x.tab || y.moves.some((m) => !m.ok)) { bad++; console.log(p, 'sheet', x, 'app', y.pts, y.tab, y.auto ? 'auto' : '', y.moves.filter((m) => !m.ok).map((m) => m.type + ':' + m.why), y.slots.map((s) => `${s.name}:${s.pos || s.cut}:${s.pts}${s.hio ? 'H' : ''}${s.legal ? '' : 'ILL'}`).join(' ')); } }
console.log(18 - bad, 'of 18 match');
