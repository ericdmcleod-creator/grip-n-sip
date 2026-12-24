import { firebaseConfig } from './config.js';
import { startApp } from './app.js';
import { NATIVE, initFirebase, firebaseStore, fetchLeaderboard, fetchSchedule } from './store.js';
if (!firebaseConfig) document.getElementById('app').innerHTML = '<p>The app isn\'t connected to Firebase yet. Add the project\'s settings to web/config.js.</p>';
else initFirebase(firebaseConfig).then((FBX) => startApp({
  FBX, NATIVE, store: firebaseStore(FBX), onUser: (cb) => FBX.au.onAuthStateChanged(FBX.auth, cb),
  api: { leaderboard: fetchLeaderboard, schedule: fetchSchedule, signOut: () => FBX.au.signOut(FBX.auth) },
})).catch((e) => { console.error(e); document.getElementById('app').innerHTML = '<p>Could not connect. Check your signal, then close and reopen the app.</p>'; });
