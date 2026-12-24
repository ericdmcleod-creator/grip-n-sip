// Turns Data Golf's outright odds into the weekly odds list, using FanDuel's prices only. No network or Firebase here, so it can be tested.
import * as E from './engine.js';
import * as SN from './season.js';

export const URL = (key) => 'https://feeds.datagolf.com/betting-tools/outrights?tour=pga&market=win&odds_format=american&file_format=json&key=' + encodeURIComponent(key);
// "Scheffler, Scottie" -> "Scottie Scheffler"
const flip = (n) => { const [a, b, ...c] = String(n).split(',').map((x) => x.trim()); return b ? [b, a, ...c].join(' ') : a; };
const american = (v) => { const n = Number(String(v ?? '').replace(/[+,\s]/g, '')); return Number.isFinite(n) && Math.abs(n) >= 100 ? n : null; };
const words = (n) => E.norm(n).split(' ').filter((w) => w.length > 3 && !/^(open|championship|tournament|classic|invitational|presented|pres|golf)$/.test(w));

// The tournament this week's list is for: the one starting in the next few days.
export const weekToFill = (events, now) => SN.inSeason(events).find((e) => e.status !== 'final' && e.firstTee > now && e.firstTee - now < 5 * 864e5) || null;
export const needsOdds = (ev) => !!ev && !String(ev.rankText || '').trim(); // never replaces a list that's already there

export function buildList(json, ev, board) {
  const rows = (json && json.odds) || [], name = (json && json.event_name) || '';
  if (!Array.isArray(rows)) return { error: 'Data Golf has no odds posted yet.' };
  if (SN.shortName(name) !== ev.short && !words(name).some((w) => words(ev.name).includes(w))) return { error: `Data Golf is still showing ${name || 'another event'}.` };
  const priced = rows.map((r) => ({ name: flip(r.player_name), price: american(r.fanduel) })).filter((r) => r.price !== null);
  if (priced.length < 30) return { error: `FanDuel prices are only up for ${priced.length} golfers.` };
  const val = (p) => (p > 0 ? p / 100 : 100 / -p); priced.sort((a, b) => val(a.price) - val(b.price));
  const text = priced.map((r, i) => `${i + 1}. ${r.name} ${r.price > 0 ? '+' : ''}${r.price}`).join('\n'), read = SN.readOdds({ ...ev, rankText: text }, board);
  if (Object.keys(read.ranks).length < 30) return { error: 'The golfer names in the odds feed could not be matched.' };
  return { text, count: priced.length, unmatched: read.unmatched };
}
