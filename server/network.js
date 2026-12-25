// Finds the address phones should use to reach this Mac.
import { networkInterfaces } from 'node:os';

export function wifiAddress(all = networkInterfaces()) {
  const found = [];
  for (const [name, list] of Object.entries(all)) {
    for (const a of list ?? []) {
      if (a.internal || (a.family !== 'IPv4' && a.family !== 4)) continue;
      if (a.address.startsWith('169.254.')) continue; // "no network" address
      const isPrivate = /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address);
      // en0 is Wi-Fi on a MacBook Air. VPN and virtual adapters go last.
      const score = (name === 'en0' ? 0 : name.startsWith('en') ? 1 : 5) + (isPrivate ? 0 : 3);
      found.push({ address: a.address, score });
    }
  }
  found.sort((a, b) => a.score - b.score);
  return found[0]?.address ?? null;
}

export function isThisMac(address = '') {
  return address === '::1' || address.replace(/^::ffff:/, '').startsWith('127.');
}
