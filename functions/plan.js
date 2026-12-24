// Decides which notifications to send. No Firebase calls here, so it can be tested on its own.
const HOUR = 3600e3;
const list = (a) => (a.length < 2 ? a.join('') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`);

// Reminders 24 hours and 2 hours before each player's own deadline, only to players whose picks aren't in.
export function reminders({ ev, deadline, submitted, users, now, sent = {} }) {
  const out = [];
  for (const u of users) {
    if (!u.playerId || submitted.has(u.playerId)) continue; const d = deadline(u.playerId); if (!d || now >= d) continue;
    const h = d - now <= 2 * HOUR ? 2 : d - now <= 24 * HOUR ? 24 : 0, key = `r${h}_${u.playerId}`;
    if (!h || sent[key]) continue;
    const mins = Math.round((d - now) / 6e4), t = mins >= 90 ? `${Math.round(mins / 60)} hours` : `${mins} minutes`;
    out.push({ uid: u.uid, key, type: 'lock', title: `${ev.short}: your picks aren't in`, body: `They lock in ${t}.` });
  }
  return out;
}
// What a phone needs to hear about, comparing the last look at the leaderboard with this one.
export const snapshot = (result) => ({ leader: leader(result), g: Object.fromEntries(Object.values(result.players).flatMap((p) => p.slots.map((s) => [s.id, s.cut ? 'cut' : s.pos && s.pos <= 10 ? 'top' : '']))) });
function leader(result) { const r = Object.values(result.players).sort((a, b) => b.pts - a.pts); return r[0] && r[0].pts > 0 && (!r[1] || r[0].pts > r[1].pts) ? r[0].pid : null; }
export function liveAlerts({ ev, prev, next, result, users, nameOf }) {
  if (!prev) return []; const out = [];
  if (next.leader && prev.leader !== next.leader) { const p = result.players[next.leader]; for (const u of users) out.push({ uid: u.uid, type: 'lead', title: `${u.playerId === p.pid ? 'You take' : `${nameOf(p.pid)} takes`} the lead`, body: `${ev.short}: ${p.pts} points this week.` }); }
  for (const u of users) {
    const p = result.players[u.playerId]; if (!p) continue; const ch = (k) => p.slots.filter((s) => next.g[s.id] === k && prev.g[s.id] !== undefined && prev.g[s.id] !== k);
    const cut = ch('cut'), top = ch('top');
    if (cut.length) out.push({ uid: u.uid, type: 'cut', title: `${list(cut.map((s) => s.name))} missed the cut`, body: `${ev.short}: your tab this week is $${p.tab}.` });
    for (const s of top) out.push({ uid: u.uid, type: 'top10', title: `${s.name} is in the top 10`, body: `${ev.short}: worth ${s.pts} points to you right now.` });
  }
  return out;
}
export function moveAlert({ ev, move, names, users, nameOf }) {
  const who = nameOf(move.pid), g = (id) => names[id] || 'a golfer';
  const title = move.type === 'swap' ? `${who} made a swap` : move.type === 'double' ? `${who} doubled down` : `${who} dropped the Golden Hammer`;
  const body = `${ev.short}: ${move.type === 'swap' ? `${g(move.out)} out, ${g(move.in)} in.` : `on ${g(move.golfer)}.`}`;
  return users.filter((u) => u.playerId !== move.pid).map((u) => ({ uid: u.uid, type: 'moves', title, body }));
}
export function finalAlerts({ ev, summary, users, nameOf }) {
  const rows = Object.entries(summary).sort((a, b) => b[1].pts - a[1].pts), win = rows.filter((r) => r[1].pts === rows[0][1].pts).map((r) => nameOf(r[0]));
  return users.map((u) => { const s = summary[u.playerId]; return { uid: u.uid, type: 'final', title: `${ev.short} is final: ${list(win)} won with ${rows[0][1].pts}`, body: s ? `You had ${s.pts} points and $${s.tab} on the tab.` : 'See the full results in the app.' }; });
}
export const oddsReady = ({ ev, users, count }) => users.map((u) => ({ uid: u.uid, type: 'odds', title: `${ev.short}: the odds list is in`, body: `${count} golfers ranked by FanDuel's odds. Make your picks.` }));
export const oddsMissing = ({ ev, users, why }) => users.filter((u) => u.role === 'admin').map((u) => ({ uid: u.uid, type: 'odds', title: `${ev.short}: no odds list yet`, body: `${why} It keeps trying until 8 PM, or you can paste one in.` }));
// Respect each person's choices, and skip anyone without a phone registered.
export const deliverable = (alerts, users) => alerts.map((a) => ({ ...a, u: users.find((x) => x.uid === a.uid) })).filter((a) => a.u && a.u.notify && a.u.notify[a.type] && (a.u.fcmTokens || []).length).map(({ u, ...a }) => ({ ...a, tokens: u.fcmTokens }));
