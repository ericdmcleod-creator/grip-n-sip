# Grip n Sip: fantasy golf league iPhone app

Built the same way as Hammers: a web app in `web/`, wrapped for iPhone with Capacitor, built by Codemagic, sent to TestFlight. The same `web/` folder also runs as a website for anyone on Android.

| Path | What it is |
|---|---|
| `web/engine.js` | All scoring rules. The values at the top (`RULES`) are the ones to change. |
| `web/season.js` | Schedule, tee times, closing out a week |
| `web/app.js`, `app.css` | Screens |
| `web/store.js`, `config.js` | Firebase and ESPN connections |
| `firestore.rules` | Who can see and change what: hidden picks, the lock deadline, commissioner powers |
| `functions/` | Server program: notifications, tee times, making weeks official |
| `tests/` | `npm test` replays all of 2026 against the league spreadsheet |

## Setup
### 1. Firebase (new project, separate from Hammers)
1. console.firebase.google.com > **Create a project** > `grip-n-sip`. If Firebase gives it a different ID, change `.firebaserc` to match.
2. **Authentication** > Sign-in method: turn on **Email/Password** and **Apple** (and **Google** if you'll use the website).
3. **Firestore Database** > Create (production mode, `nam5`). Open **Rules**, paste in all of `firestore.rules`, Publish.
4. Project settings > Your apps > **Web** (`</>`): copy the config values into `web/config.js`, replacing `null`.
5. Project settings > Add app > **iOS**, bundle ID `com.gripnsip.app`: download `GoogleService-Info.plist` and put it in `ios/App/App/`. The iPhone build fails without it.

### 2. Apple
1. developer.apple.com > Identifiers > **+** > App ID `com.gripnsip.app`. Tick **Push Notifications** and **Sign in with Apple**.
2. App Store Connect > Apps > **+** > New App, name `Grip n Sip`, that bundle ID. Copy its **Apple ID** number into `codemagic.yaml` (`APP_STORE_APPLE_ID`).
3. Firebase > Project settings > Cloud Messaging: upload an APNs push key (`.p8`), with its Key ID and your Team ID. The key you made for Hammers works for every app on the same Apple team.

### 3. Codemagic
1. Add application > GitHub > `grip-n-sip`. It reuses your `hammers_asc` key and Apple Distribution certificate.
2. developer.apple.com > Profiles > **+** > App Store Connect > `com.gripnsip.app` > your certificate. Then Codemagic > Code signing identities > Fetch profiles.
3. Start new build > `ios-testflight`.

### 4. Server program (notifications, automatic results)
Upgrade the Firebase project to **Blaze** and set a budget alert. In console.cloud.google.com open Cloud Shell with this project selected, upload the project zip, then:
```
unzip -o "Grip n Sip iPhone App.zip" -d gripnsip && cd gripnsip && npm install --prefix functions
npx firebase-tools login --no-localhost
npx firebase-tools deploy --only functions,firestore:rules --project grip-n-sip
```
The first deploy asks for `DATAGOLF_KEY`. Get it from datagolf.com/api-access (needs Scratch PLUS) and paste it there and nowhere else: Google stores it as a secret, and it never reaches the phones, GitHub or the app's database. To change it later: `npx firebase-tools functions:secrets:set DATAGOLF_KEY`, then deploy again.

Without this step picks, live scores and mulligans still work, but there are no notifications and the commissioner has to tap **Make it official** each week and keep tee times current by opening the app.

### 5. First launch
**Sign up yourself before you invite anyone. The first account becomes the commissioner.** Tap **Set up 2027**, then pick your name. Friends sign up, pick theirs, and you approve them under More > Players and logins.

## Each week
Nothing, normally. FanDuel's odds come in Tuesday at 11 PM Houston time through Data Golf. If they aren't up yet, the server retries hourly on Wednesday from 6 AM to 8 PM and tells the commissioner at 9 AM. A list you enter by hand under More > Run this week is never overwritten; clear it to let the server fill it in. Expect to enter the Zurich Classic by hand, since it's a team event.

## Limits
- ESPN's feed is free but unofficial, and could change or go down. Scores can be corrected under Run this week > Fix a score.
- TestFlight builds expire after 90 days, so push a new build at least once mid-season.
