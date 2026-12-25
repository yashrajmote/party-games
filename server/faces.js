// Friends' photos from the friends/ folder, and checks on uploaded selfies.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { EXPRESSIONS } from '../public/shared/options.js';
import { cleanName } from './room.js';

const run = promisify(execFile);
const PHOTO = /\.(jpe?g|png|heic|heif|webp)$/i;

// "Sam-shocked.jpg" -> { name: "Sam", expression: "shocked" }
export function parsePhotoName(file) {
  if (file.startsWith('.') || !PHOTO.test(file)) return null;
  const base = file.replace(PHOTO, '');
  const match = base.match(/^(.*?)[-_ ]+(shocked|angry|laughing|normal)$/i);
  const name = cleanName(match ? match[1] : base);
  if (!name) return null;
  return { name, expression: match ? match[2].toLowerCase() : 'normal' };
}

// Only real JPEG, PNG or WebP bytes are accepted from phones.
export function isImage(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 100) return false;
  const jpeg = buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  const png = buf.readUInt32BE(0) === 0x89504e47;
  const webp = buf.toString('latin1', 0, 4) === 'RIFF' && buf.toString('latin1', 8, 12) === 'WEBP';
  return jpeg || png || webp;
}

export class FriendPhotos {
  constructor(folder) {
    this.folder = folder;
    this.cache = new Map(); // file + size -> { modified, bytes }
  }

  // Reads the folder each time, so new photos appear without a restart.
  async list() {
    const friends = new Map();
    let files = [];
    try { files = await readdir(this.folder); } catch { return friends; }
    for (const file of files.sort()) {
      const info = parsePhotoName(file);
      if (!info) continue;
      const key = info.name.toLowerCase();
      if (!friends.has(key)) friends.set(key, { name: info.name, files: {} });
      friends.get(key).files[info.expression] ??= file;
    }
    for (const [key, f] of friends) if (!f.files.normal) friends.delete(key);
    return friends;
  }

  async photo(name, expression = 'normal', size = 1400) {
    if (!EXPRESSIONS.includes(expression)) return null;
    const friend = (await this.list()).get(String(name).toLowerCase());
    const file = friend?.files[expression];
    if (!file) return null;
    const full = path.join(this.folder, file);
    const modified = (await stat(full)).mtimeMs;
    const key = `${file}|${size}`;
    const hit = this.cache.get(key);
    if (hit?.modified === modified) return hit.bytes;
    const bytes = await toJpeg(full, size);
    this.cache.set(key, { modified, bytes });
    return bytes;
  }
}

// Uses the Mac's built-in "sips" tool, which also understands iPhone HEIC photos.
async function toJpeg(file, size) {
  const dir = await mkdtemp(path.join(tmpdir(), 'party-photo-'));
  try {
    const out = path.join(dir, 'photo.jpg');
    await run('/usr/bin/sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '88', '-Z', String(size), file, '--out', out]);
    return await readFile(out);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
