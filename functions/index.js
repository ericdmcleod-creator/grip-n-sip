// Grip n' Sip server program. Every 2 minutes: keeps tee times current, watches live scores for notifications, and makes the week official.
// The app shows live scores without this (phones read ESPN directly); this adds notifications and hands-off results.
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { onDocumentCreated } from 'firebase-functions/v2/firestore';
import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue, Timestamp } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import * as E from './engine.js';
import * as SN from './season.js';
import * as P from './plan.js';
import * as O from './odds.js';
import { defineSecret } from 'firebase-functions/params';

initializeApp();
const db = getFirestore(), region = 'us-central1';
const ms = (v) => (v && v.toMillis ? v.toMillis() : v || null), rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data() }));
const getUsers = async () => (await db.collection('users').where('status', '==', 'approved').get()).docs.map((d) => ({ uid: d.id, ...d.data() }));
const getEvents = async () => rows(await db.collection('events').get()).map((e) => ({ ...e, firstTee: ms(e.firstTee) }));
const getPlayers = async () => rows(await db.collection('players').get());

async function send(alerts, users) {
  for (const s of P.deliverable(alerts, users)) {
    const res = await getMessaging().sendEachForMulticast({ tokens: s.tokens, notification: { title: s.title, body: s.body }, apns: { payload: { aps: { sound: 'default' } } } });
    // Drop phones that no longer accept notifications.
    const dead = res.responses.map((r, i) => (!r.success && /registration-token/.test((r.error && r.error.code) || '') ? s.tokens[i] : null)).filter(Boolean);
    if (dead.length) await db.collection('users').doc(s.uid).update({ fcmTokens: FieldValue.arrayRemove(...dead) });
  }
}
export const tick = onSchedule({ schedule: 'every 2 minutes', region, timeZone: 'America/Chicago', maxInstances: 1 }, async () => {
  const now = Date.now(), events = await getEvents(), ev = SN.inSeason(events).find((e) => e.status !== 'final');
  if (!ev || !ev.firstTee || ev.firstTee - now > 5 * 864e5) return;
  const ref = db.collection('events').doc(ev.id), pre = now < ev.firstTee, stateRef = ref.collection('live').doc('server');
  if (pre && Math.floor(now / 6e4) % 10 > 1) return; // before the tournament, every 10 minutes is plenty
  const r = await fetch('https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=pga&event=' + ev.id);
  if (!r.ok) throw new Error('ESPN ' + r.status);
  const board = E.parseBoard(await r.json()), users = await getUsers(), players = await getPlayers(), nameOf = (pid) => (players.find((p) => p.id === pid) || {}).name || 'Someone';
  if (!board) return;
  const patch = SN.teePatch(ev, board, now);
  if (Object.keys(patch).length) { await ref.update({ ...patch, ...(patch.firstTee ? { firstTee: Timestamp.fromMillis(patch.firstTee) } : {}) }); Object.assign(ev, patch); }
  const st = (await stateRef.get()).data() || {};
  if (now < ev.firstTee) {
    const submitted = new Set((await ref.collection('submitted').get()).docs.map((d) => d.id)), rem = P.reminders({ ev, deadline: (pid) => E.deadlineFor(ev, pid), submitted, users, now, sent: st.sent });
    if (rem.length) { await stateRef.set({ sent: Object.fromEntries(rem.map((x) => [x.key, true])) }, { merge: true }); await send(rem, users); }
    return;
  }
  if (!board.golfers.length) return;
  const picks = Object.fromEntries((await ref.collection('picks').get()).docs.map((d) => [d.id, d.data()])), moves = rows(await ref.collection('moves').get()).map((m) => ({ ...m, at: ms(m.at) }));
  const input = SN.weekInput({ ev, events, players, board, picks, moves, now }), result = E.scoreEvent(input), next = P.snapshot(result);
  await ref.collection('live').doc('board').set({ json: JSON.stringify({ ...board, at: now }), at: Timestamp.now() });
  await send(P.liveAlerts({ ev, prev: st.snap ? JSON.parse(st.snap) : null, next, result, users, nameOf }), users);
  const over = board.state === 'post' ? st.overSince || now : null;
  await stateRef.set({ snap: JSON.stringify(next), overSince: over }, { merge: true });
  // Official an hour after the tournament ends, so late scoring corrections are in. A week the commissioner reopened waits for them.
  if (over && now - over >= 3600e3 && !ev.finalAt) {
    const c = SN.closeWeek(input, { ev, events, players });
    await ref.update({ summary: c.summary, status: 'final', finalAt: now }); if (c.next) await db.collection('events').doc(c.next.id).update({ lastPlace: c.next.lastPlace });
    await send(P.finalAlerts({ ev, summary: c.summary, users, nameOf }), users);
  }
});
// Odds list: Tuesday 11 PM Houston time. If FanDuel's prices aren't up yet, keeps trying hourly on Wednesday.
const DATAGOLF_KEY = defineSecret('DATAGOLF_KEY');
async function pullOdds(lastTry) {
  const now = Date.now(), ev = O.weekToFill(await getEvents(), now); if (!O.needsOdds(ev)) return;
  const ref = db.collection('events').doc(ev.id), users = await getUsers(); let got;
  try {
    const r = await fetch(O.URL(DATAGOLF_KEY.value())); if (!r.ok) throw new Error(`Data Golf answered ${r.status}.`);
    const e = await fetch('https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=pga&event=' + ev.id).then((x) => x.json()).catch(() => null);
    got = O.buildList(await r.json(), ev, e && E.parseBoard(e));
  } catch (x) { got = { error: /^Data Golf answered/.test(x.message) ? x.message : 'Could not reach Data Golf.' }; } // never log the address: it contains the key
  if (got.error) {
    console.warn('odds', ev.short, got.error); await ref.update({ oddsError: got.error });
    if (lastTry) await send(P.oddsMissing({ ev, users, why: got.error }), users); return;
  }
  // Check again just before saving, in case the commissioner pasted a list in the meantime.
  const saved = await db.runTransaction(async (t) => { if (!O.needsOdds((await t.get(ref)).data())) return false; t.update(ref, { rankText: got.text, rankFrom: 'FanDuel, by way of Data Golf', rankAt: now, oddsError: null }); return true; });
  if (saved) await send(P.oddsReady({ ev, users, count: got.count }), users);
}
export const oddsTuesday = onSchedule({ schedule: '0 23 * * 2', region, timeZone: 'America/Chicago', secrets: [DATAGOLF_KEY], maxInstances: 1 }, () => pullOdds(false));
export const oddsWednesday = onSchedule({ schedule: '0 6-20 * * 3', region, timeZone: 'America/Chicago', secrets: [DATAGOLF_KEY], maxInstances: 1 }, () => pullOdds(new Date().toLocaleString('en-US', { timeZone: 'America/Chicago', hour: 'numeric', hour12: false }) === '09'));
export const onMove = onDocumentCreated({ document: 'events/{eid}/moves/{id}', region }, async (x) => {
  const move = x.data.data(), ref = db.collection('events').doc(x.params.eid), [e, b, users, players] = await Promise.all([ref.get(), ref.collection('live').doc('board').get(), getUsers(), getPlayers()]);
  const names = b.exists ? Object.fromEntries(JSON.parse(b.data().json).golfers.map((g) => [g.id, g.name])) : {};
  await send(P.moveAlert({ ev: e.data(), move, names, users, nameOf: (pid) => (players.find((p) => p.id === pid) || {}).name || 'Someone' }), users);
});
