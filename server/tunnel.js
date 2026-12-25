// Gives the secure door a public https address, using ngrok. iPhones only share movement with https pages.
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';

const PLACES = ['/opt/homebrew/bin/ngrok', '/usr/local/bin/ngrok'];

// Returns { url, close }. Throws an Error with plain words if it can't.
export function openTunnel(port, { seconds = 15, command = PLACES.find(existsSync) ?? 'ngrok' } = {}) {
  return new Promise((done, fail) => {
    const ngrok = spawn(command, ['http', `127.0.0.1:${port}`, '--log', 'stdout', '--log-format', 'json'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let settled = false, rest = '', trouble = '';
    const close = () => { process.off('exit', close); if (ngrok.exitCode === null) ngrok.kill(); };
    process.once('exit', close); // never leave the tunnel open by accident
    const stop = (words) => { if (settled) return; settled = true; clearTimeout(timer); close(); fail(new Error(words)); };
    const timer = setTimeout(() => stop(`The secure connection did not open. Is this Mac online?${trouble ? ` (${trouble})` : ''}`), seconds * 1000);
    ngrok.on('error', () => stop('ngrok is not installed on this Mac, so phones cannot connect securely.'));
    ngrok.on('exit', () => {
      if (/proxy/i.test(trouble)) return stop('This Terminal sends its traffic through a proxy, which free ngrok does not allow. Start the server from a normal Terminal window.');
      return stop(`ngrok stopped.${trouble ? ` It said: ${trouble}` : ''}`);
    });
    const read = (chunk) => {
      rest += chunk;
      const lines = rest.split('\n');
      rest = lines.pop();
      for (const line of lines) {
        let news; try { news = JSON.parse(line); } catch { if (/ERR_NGROK|ERROR/.test(line)) trouble ||= line.replace(/^ERROR:\s*/, '').trim().slice(0, 160); continue; }
        if (news.err && news.err !== '<nil>') trouble = String(news.err).replace(/\s+/g, ' ').slice(0, 160);
        if (!settled && news.msg === 'started tunnel' && /^https:\/\//.test(news.url ?? '')) { settled = true; clearTimeout(timer); done({ url: news.url, close }); }
      }
    };
    ngrok.stdout.on('data', read);
    ngrok.stderr.on('data', read);
  });
}
