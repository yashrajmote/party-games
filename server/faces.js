// Friends' photos from the friends/ folder, and checks on uploaded selfies.
import { execFile } from 'node:child_process';
import { mkdtemp, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { EXPRESSIONS, HAIR_COLORS, HAIR_STYLES } from '../public/shared/options.js';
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

// Keeps only the choices we know, so a damaged file can't break anything.
export function cleanLook(look) {
  const out = {};
  if (HAIR_STYLES.some((h) => h.id === look?.style)) out.style = look.style;
  if (HAIR_COLORS.some((h) => h.id === look?.color)) out.color = look.color;
  if (typeof look?.glasses === 'boolean') out.glasses = look.glasses;
  return Object.keys(out).length ? out : null;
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

  // Saved hair and glasses for each friend, in friends/looks.json.
  async looks() {
    try { return JSON.parse(await readFile(path.join(this.folder, 'looks.json'), 'utf8')) ?? {}; } catch { return {}; }
  }

  async look(name) { return cleanLook((await this.looks())[String(name).toLowerCase()]); }

  async saveLook(name, look) {
    const key = String(name).toLowerCase(), clean = cleanLook(look);
    if (!clean || !(await this.list()).has(key)) return false;
    const all = { ...(await this.looks()), [key]: clean };
    await writeFile(path.join(this.folder, 'looks.json'), `${JSON.stringify(all, null, 2)}\n`);
    return true;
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
