// The flat graphics for Laser Heist: Vesper's words, alarms left, the clock, security footage and mugshots.
import gsap from 'gsap';
import { LINES } from '/shared/heist/script.js';

const CHARGES = ['Suspicious elbows', 'Loud thinking', 'Reckless wobbling', 'Dancing near art', 'Improper tiptoeing', 'Being too tall', 'Grinning at a guard', 'Unlicensed sneaking', 'Heavy breathing', 'Walking like a giraffe'];
const WHY = { jolt: 'moved too fast', tilt: 'tipped the tray', moved: 'moved on red' };
const el = (tag, className, parent, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text !== undefined) e.textContent = text; parent?.append(e); return e; };

export function loadStyle() {
  if (document.querySelector('#heist-style')) return Promise.resolve();
  return new Promise((done) => { const link = el('link'); Object.assign(link, { id: 'heist-style', rel: 'stylesheet', href: '/tv/games/laser-heist/heist.css', onload: done, onerror: done }); document.head.append(link); });
}

export function createScreen(frame, canvas) {
  const root = el('div', '', null); root.id = 'heist';
  frame.insertBefore(root, frame.querySelector('#hud'));
  const red = el('div', 'red', root), word = el('div', 'word', root), bells = el('div', 'bells', root), room = el('div', 'room', root), way = el('div', 'way', root), clock = el('div', 'clock', root);
  const phones = el('div', 'phones', root), title = el('div', 'title', root), credits = el('div', 'credits', root), vesper = el('div', 'vesper', root), cctv = el('div', 'cctv', root), mugs = el('div', 'mugs', root), shade = el('div', 'shade', root);
  const bar = el('i', '', way), hidden = [word, bells, room, way, clock, phones, title, credits, vesper, cctv, mugs];
  for (const e of hidden) e.hidden = true;
  const roomName = el('span', '', room), roomNote = el('small', '', room);
  const who = el('b', '', vesper, 'Vesper'), said = el('span', '', vesper);
  void who;
  el('div', 'roll', cctv); el('div', 'rec', cctv, 'REC'); const when = el('div', 'when', cctv), mark = el('div', 'mark', cctv), blame = el('div', 'who', cctv), name = el('b', '', blame), why = el('span', '', blame);
  let hush = null;

  const api = {
    say(line) {
      const text = LINES[line]?.text ?? line;
      clearTimeout(hush);
      said.textContent = text; vesper.hidden = false;
      gsap.fromTo(vesper, { y: 40, opacity: 0 }, { y: 0, opacity: 1, duration: 0.3, ease: 'back.out(1.6)' });
      hush = setTimeout(() => { vesper.hidden = true; }, api.length(line) * 1000);
    },
    length: (line) => Math.max(1.6, (LINES[line]?.text ?? line).split(' ').length * 0.36 + 1.6),
    hush() { clearTimeout(hush); vesper.hidden = true; },
    red(on) { red.classList.toggle('on', on); },
    word(text) { if (word.textContent === text && !word.hidden) return; word.hidden = !text; word.textContent = text ?? ''; if (text) gsap.fromTo(word, { scale: 1.5 }, { scale: 1, duration: 0.35, ease: 'elastic.out(1, .5)' }); },
    bells(used, total) { bells.hidden = false; while (bells.children.length < total) el('i', '', bells); while (bells.children.length > total) bells.lastChild.remove(); [...bells.children].forEach((b, i) => b.classList.toggle('on', i < used)); },
    room(text, note) { room.hidden = !text; roomName.textContent = text ?? ''; roomNote.textContent = note ?? ''; },
    way(part) { way.hidden = part === null; if (part !== null) bar.style.transform = `scaleX(${part.toFixed(3)})`; },
    clock(seconds) { clock.hidden = seconds === null; if (seconds === null) return; const text = String(Math.ceil(seconds)); if (clock.textContent !== text) clock.textContent = text; clock.classList.toggle('late', seconds <= 10); },
    title(text, note) {
      gsap.killTweensOf(title); title.hidden = !text;
      if (!text) return;
      title.replaceChildren(text); if (note) el('small', '', title, note);
      gsap.fromTo(title, { opacity: 0, scale: 1.12 }, { opacity: 1, scale: 1, duration: 0.8, ease: 'power3.out' });
    },
    dropTitle() { gsap.to(title, { opacity: 0, duration: 0.4, onComplete: () => { title.hidden = true; } }); },
    // list: [{ name, color, note, in }] while everyone answers their phone
    phones(list) {
      phones.hidden = !list;
      if (!list) return;
      while (phones.children.length < list.length) { const d = el('div', '', phones); el('b', '', d).style.fontWeight = 400; el('span', '', d); }
      while (phones.children.length > list.length) phones.lastChild.remove();
      list.forEach((p, i) => { const d = phones.children[i]; d.style.setProperty('--me', p.color); d.classList.toggle('in', p.in); d.children[0].textContent = p.name; d.children[1].textContent = p.note; });
    },
    footage(on, camera = '') { canvas.classList.toggle('footage', on); root.classList.toggle('watching', on); frame.classList.toggle('watching', on); cctv.hidden = !on; if (on) { when.textContent = camera; mark.hidden = blame.hidden = true; } },
    blame(names, reason, box) {
      if (blame.hidden) { blame.hidden = mark.hidden = false; gsap.fromTo(name, { scale: 2.2, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.28, ease: 'power4.out' }); }
      name.textContent = names.join(' and '); why.textContent = names.length > 1 ? 'jolted together' : WHY[reason] ?? WHY.jolt;
      if (box) { mark.style.left = `${box.x}px`; mark.style.top = `${box.y}px`; mark.style.setProperty('--s', `${Math.round(box.size)}px`); } else mark.hidden = true;
    },
    // list: [{ name, color, picture, alarms }]
    mugshots(list, heading) {
      mugs.hidden = !list;
      if (!list) return;
      const across = list.length > 5 ? Math.ceil(list.length / 2) : list.length;
      mugs.classList.toggle('many', list.length > 5);
      mugs.replaceChildren(); el('h3', '', mugs, heading);
      const row = el('div', 'row', mugs); row.style.setProperty('--n', across);
      const start = Math.floor(Math.random() * CHARGES.length);
      list.forEach((p, i) => {
        const m = el('div', 'mug', row); m.style.setProperty('--me', p.color);
        if (p.picture) { const img = el('img', '', m); img.src = p.picture; img.alt = ''; }
        const d = el('div', '', m); el('b', '', d, p.name); el('span', '', d, p.alarms ? `${p.alarms} ${p.alarms === 1 ? 'alarm' : 'alarms'}` : CHARGES[(start + i) % CHARGES.length]);
        gsap.fromTo(m, { y: -900, rotation: (i % 2 ? 1 : -1) * 22 }, { y: 0, rotation: (i % 2 ? 1 : -1) * (1.2 + (i % 3)), duration: 0.55, delay: 0.25 + i * 0.16, ease: 'back.out(1.3)' });
      });
    },
    // rows: [{ name, color, picture, note }]
    credits(heading, rows) {
      credits.hidden = !rows;
      if (!rows) return;
      credits.classList.toggle('many', rows.length > 5);
      credits.replaceChildren(); el('h3', '', credits, heading);
      for (const p of rows) { const d = el('div', '', credits); d.style.setProperty('--me', p.color); if (p.picture) { const img = el('img', '', d); img.src = p.picture; img.alt = ''; } el('b', '', d, p.name).style.fontWeight = 400; el('span', '', d, p.note); }
      gsap.from(credits.children, { x: -900, duration: 0.7, stagger: 0.12, ease: 'power3.out' });
    },
    dark(on, seconds = 0.4) { gsap.killTweensOf(shade); if (!seconds) gsap.set(shade, { opacity: on ? 1 : 0 }); else gsap.to(shade, { opacity: on ? 1 : 0, duration: seconds }); },
    clear() { api.footage(false); api.red(false); api.hush(); for (const e of hidden) e.hidden = true; },
    dispose() { clearTimeout(hush); canvas.classList.remove('footage'); frame.classList.remove('watching'); gsap.killTweensOf([title, shade, vesper]); root.remove(); },
  };
  return api;
}
