// Season setup shared by the app and the server program: schedule, tee times, and closing out a week.
import * as E from './engine.js';
import { TOUR } from './tour.js';

const SKIP = /puerto rico|myrtle beach|isco|corales|punta ?cana|tbd|additional event/i;
export const isMajor = (n) => /^masters|^pga championship|^u\.?s\.? open|^the open/i.test(n);
const SHORT = [[/phoenix/i, 'Phoenix Open'], [/pebble/i, 'Pebble Beach'], [/genesis invitational/i, 'Genesis'], [/cognizant/i, 'Cognizant'], [/palmer/i, 'Arnold Palmer'], [/players/i, 'The Players'], [/valspar/i, 'Valspar'], [/houston/i, 'Houston Open'], [/valero/i, 'Valero'], [/^masters/i, 'The Masters'], [/heritage/i, 'RBC Heritage'], [/zurich/i, 'Zurich'], [/cadillac/i, 'Cadillac'], [/truist/i, 'Truist'], [/^pga champ/i, 'PGA Championship'], [/byron/i, 'Byron Nelson'], [/schwab/i, 'Charles Schwab'], [/memorial/i, 'Memorial'], [/canadian/i, 'Canadian Open'], [/^u\.?s\.? open/i, 'U.S. Open'], [/travelers/i, 'Travelers'], [/deere/i, 'John Deere'], [/scottish/i, 'Scottish Open'], [/^the open/i, 'The Open']];
export const shortName = (n) => (SHORT.find(([re]) => re.test(n)) || [0, n])[1];
// Used until ESPN posts tee times. Deliberately early, so picks never stay open after play has started.
function guessTee(name, start) { return Date.parse(`${start}T${/^the open/i.test(name) ? '05:30' : /scottish/i.test(name) ? '06:00' : '10:45'}:00Z`); }

// League season = Pebble Beach or Phoenix, whichever is first, through The Open. Main PGA Tour event each week.
export function buildSeason(calendar, year) {
  const list = calendar.filter((c) => !SKIP.test(c.name)).sort((a, b) => a.start.localeCompare(b.start));
  const a = list.findIndex((c) => /pebble|phoenix/i.test(c.name)), z = list.findIndex((c) => /^the open/i.test(c.name));
  return list.map((c, i) => ({ id: c.id, season: year, name: c.name, short: shortName(c.name), start: c.start, end: c.end, major: isMajor(c.name), on: i >= a && i <= z, firstTee: guessTee(c.name, c.start), teeSet: false, status: 'upcoming' }))
    .filter((e, i) => i >= Math.max(0, a - 2) && i <= z);
}
export const inSeason = (events) => events.filter((e) => e.on !== false).sort((a, b) => a.start.localeCompare(b.start));

// Tee times to save from a fresh ESPN board. Times that have already passed are frozen (the rules go by the originally scheduled time).
export function teePatch(ev, board, now) {
  const p = {}, s = board.starts || {}, old = ev.starts || {};
  if (s[1] && s[1] !== ev.firstTee && now < E.lockAt(ev) && now < E.lockAt({ firstTee: s[1] })) { p.firstTee = s[1]; p.teeSet = true; } else if (s[1] && s[1] === ev.firstTee && !ev.teeSet) p.teeSet = true;
  const starts = { ...old }; let ch = false;
  for (const r of [2, 3, 4]) if (s[r] && s[r] !== old[r] && (!old[r] || now < old[r])) { starts[r] = s[r]; ch = true; }
  if (ch) p.starts = starts;
  return p;
}
// Golfers who aren't in the posted field (or all of them, before it's posted). Team events only have the teams ESPN lists.
export const isTeams = (ev) => /zurich/i.test(ev.name);
export function notInField(ev, board) { if (isTeams(ev)) return []; const ids = new Set(((board && board.golfers) || []).map((g) => g.id)); return TOUR.filter((g) => !ids.has(g.id)); }
export const readOdds = (ev, board) => E.parseRanks(ev.rankText || '', (board && board.golfers) || [], notInField(ev, board));
// Everything the scoring engine needs for one tournament.
export function weekInput({ ev, events, players, board, picks, moves, now }) {
  const season = inSeason(events), prior = season.slice(0, season.findIndex((e) => e.id === ev.id)), active = players.filter((p) => p.active !== false);
  const starts = { ...((board && board.starts) || {}), ...(ev.starts || {}) };
  const ranks = readOdds(ev, board).ranks;
  return { ev: { ...ev, starts, ranks }, board, picks, moves, before: E.beforeEvent(prior, players), pids: active.map((p) => p.id), now };
}
// Close out a week: the saved result, plus who collects the picks next week.
export function closeWeek(input, { ev, events, players }) {
  const summary = E.summarize(E.scoreEvent(input)), season = inSeason(events).map((e) => (e.id === ev.id ? { ...e, summary } : e));
  const i = season.findIndex((e) => e.id === ev.id), next = season[i + 1];
  return { summary, next: next ? { id: next.id, lastPlace: E.lastPlace(season.slice(0, i + 1), players.filter((p) => p.active !== false)) } : null };
}
