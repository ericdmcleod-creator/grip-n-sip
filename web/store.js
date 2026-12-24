// Everything that talks to Firebase. The screens only use the functions returned by firebaseStore(), so the demo can swap in its own.
const FB = 'https://www.gstatic.com/firebasejs/10.12.2/';
export const NATIVE = !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());

export async function initFirebase(cfg) {
  const [{ initializeApp }, fs, au] = await Promise.all([import(FB + 'firebase-app.js'), import(FB + 'firebase-firestore.js'), import(FB + 'firebase-auth.js')]);
  const app = initializeApp(cfg);
  // In the iPhone app, getAuth() can hang (it waits on a browser-only sign-in helper), so set up auth directly.
  const auth = NATIVE ? au.initializeAuth(app, { persistence: [au.indexedDBLocalPersistence, au.browserLocalPersistence] }) : au.getAuth(app);
  return { fs, au, app, db: fs.getFirestore(app), auth };
}

const ms = (v) => (v && v.toMillis ? v.toMillis() : v || null);
export function firebaseStore({ fs, db }) {
  const doc = (...p) => fs.doc(db, ...p), col = (...p) => fs.collection(db, ...p), T = (v) => (v ? fs.Timestamp.fromMillis(v) : null);
  const rows = (s) => s.docs.map((d) => ({ id: d.id, ...d.data({ serverTimestamps: 'estimate' }) }));
  const evOut = (e) => ({ ...e, firstTee: ms(e.firstTee) });
  const evIn = (p) => ('firstTee' in p ? { ...p, firstTee: T(p.firstTee) } : p);
  return {
    watchPlayers: (cb, err) => fs.onSnapshot(col('players'), (s) => cb(rows(s)), err),
    watchEvents: (cb, err) => fs.onSnapshot(col('events'), (s) => cb(rows(s).map(evOut)), err),
    // Before the first tee shot the security rules only let you read your own picks (last place can read them all).
    watchPicks(eid, pid, all, cb, err) {
      const out = (d) => ({ ...d, at: ms(d.at) });
      if (all) return fs.onSnapshot(col('events', eid, 'picks'), (s) => cb(Object.fromEntries(rows(s).map((d) => [d.id, out(d)]))), err);
      return fs.onSnapshot(doc('events', eid, 'picks', pid), (s) => cb(s.exists() ? { [pid]: out(s.data({ serverTimestamps: 'estimate' })) } : {}), err);
    },
    watchMoves: (eid, cb, err) => fs.onSnapshot(col('events', eid, 'moves'), (s) => cb(rows(s).map((m) => ({ ...m, at: ms(m.at) }))), err),
    watchSubmitted: (eid, cb, err) => fs.onSnapshot(col('events', eid, 'submitted'), (s) => cb(new Set(s.docs.map((d) => d.id))), err),
    async getBoard(eid) { const s = await fs.getDoc(doc('events', eid, 'live', 'board')); return s.exists() ? JSON.parse(s.data().json) : null; },
    async saveBoard(eid, board) { await fs.setDoc(doc('events', eid, 'live', 'board'), { json: JSON.stringify(board), at: fs.serverTimestamp() }); },
    async savePicks(eid, pid, uid, golfers, names) {
      const b = fs.writeBatch(db);
      b.set(doc('events', eid, 'picks', pid), { golfers, names, by: uid, at: fs.serverTimestamp() });
      b.set(doc('events', eid, 'submitted', pid), { at: fs.serverTimestamp() });
      await b.commit();
    },
    async addMove(eid, m) { await fs.addDoc(col('events', eid, 'moves'), { ...m, at: fs.serverTimestamp() }); },
    async deleteMove(eid, id) { await fs.deleteDoc(doc('events', eid, 'moves', id)); },
    async saveEvent(id, patch) { await fs.setDoc(doc('events', id), evIn(patch), { merge: true }); },
    // Replaces whole fields (a merge would keep old entries inside summary).
    async updateEvent(id, patch) { await fs.updateDoc(doc('events', id), evIn(patch)); },
    async deleteEvent(id) { await fs.deleteDoc(doc('events', id)); },
    async savePlayer(p) { await fs.setDoc(doc('players', p.id), p, { merge: true }); },
    // Accounts: users/{uid} = { playerId, name, email, status: 'pending'|'approved', role: 'member'|'admin', notify, fcmTokens }
    async getUser(uid) { const s = await fs.getDoc(doc('users', uid)); return s.exists() ? s.data() : null; },
    watchUser: (uid, cb) => fs.onSnapshot(doc('users', uid), (s) => cb(s.exists() ? s.data() : null), () => {}),
    async updateUser(uid, patch) { await fs.updateDoc(doc('users', uid), patch); },
    async addPushToken(uid, token) { await fs.updateDoc(doc('users', uid), { fcmTokens: fs.arrayUnion(token) }); },
    async listUsers() { return (await fs.getDocs(col('users'))).docs.map((d) => ({ uid: d.id, ...d.data() })); },
    async listClaims() { return new Set((await fs.getDocs(col('claims'))).docs.map((d) => d.id)); },
    async getAdmin() { const s = await fs.getDoc(doc('meta', 'admin')); return s.exists() ? s.data() : null; },
    // The first person to create an account becomes the commissioner (meta/admin can only be written once).
    async claimAdmin(uid) { await fs.setDoc(doc('meta', 'admin'), { uid, at: fs.serverTimestamp() }); },
    async claimPlayer(uid, p, email, admin) {
      const b = fs.writeBatch(db);
      b.set(doc('claims', p.id), { uid });
      b.set(doc('users', uid), { playerId: p.id, name: p.name, email: email || '', status: admin ? 'approved' : 'pending', role: admin ? 'admin' : 'member', notify: { odds: true, lock: true, moves: true, cut: true, top10: false, lead: true, final: true }, createdAt: fs.serverTimestamp() });
      await b.commit();
    },
    async removeUser(uid, playerId) { const b = fs.writeBatch(db); b.delete(doc('users', uid)); if (playerId) b.delete(doc('claims', playerId)); await b.commit(); },
  };
}

// ---------- ESPN (free public feed, unofficial) ----------
const LB = 'https://site.web.api.espn.com/apis/site/v2/sports/golf/leaderboard?league=pga&event=';
const SB = 'https://site.api.espn.com/apis/site/v2/sports/golf/pga/scoreboard?dates=';
export async function fetchLeaderboard(eid) { const r = await fetch(LB + encodeURIComponent(eid)); if (!r.ok) throw new Error('ESPN ' + r.status); return r.json(); }
export async function fetchSchedule(year) {
  const r = await fetch(SB + year); if (!r.ok) throw new Error('ESPN ' + r.status);
  const j = await r.json(); return ((j.leagues && j.leagues[0].calendar) || []).map((c) => ({ id: String(c.id), name: c.label, start: c.startDate.slice(0, 10), end: c.endDate.slice(0, 10) }));
}
