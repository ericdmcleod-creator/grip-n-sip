// Copies the web app into www/ (what goes inside the iPhone app) and keeps the server's copy of the scoring engine identical.
import { cpSync, rmSync } from 'node:fs';
rmSync('www', { recursive: true, force: true });
cpSync('web', 'www', { recursive: true });
for (const f of ['engine.js', 'season.js', 'tour.js']) cpSync(`web/${f}`, `functions/${f}`);
console.log('web app copied to www/, scoring engine copied to functions/');
