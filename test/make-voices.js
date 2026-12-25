// Makes temporary voices for Vesper with the Mac's built-in speech. Run it again after changing her lines:
//   npm run voices              uses Moira
//   npm run voices -- Karen     uses another voice (type  say -v '?'  in Terminal to see them all)
// A friend's recordings in voice/recorded are never touched, and always win over these.
import { execFile } from 'node:child_process';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { LINES } from '../public/shared/heist/script.js';

const run = promisify(execFile), voice = process.argv[2] || 'Moira';
const folder = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'voice', 'temporary');
await mkdir(folder, { recursive: true });
const FAST = { freeze: 190, go: 190, 'escape-late': 195, 'escape-in': 180 }; // words per minute; the rest are unhurried
const left = Object.entries(LINES);
async function helper() {
  while (left.length) {
    const [name, { text }] = left.shift(), rough = path.join(folder, `${name}.aiff`), done = path.join(folder, `${name}.m4a`);
    await run('say', ['-v', voice, '-r', String(FAST[name] ?? 160), '-o', rough, text]);
    await run('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', rough, done]);
    await rm(rough);
  }
}
await Promise.all(Array.from({ length: 6 }, helper)); // six lines at a time, because "say" is slow
console.log(`Made ${Object.keys(LINES).length} lines with the voice "${voice}".`);
