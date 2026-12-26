// The flat graphics for Laser Heist: how to play, chapter cards, Vesper's words, alarms left, the way out,
// security footage, mugshots and tomorrow's newspaper.
import gsap from 'gsap';
import { LINES } from '/shared/heist/script.js';

const CHARGES = ['Suspicious elbows', 'Loud thinking', 'Reckless wobbling', 'Dancing near art', 'Improper tiptoeing', 'Being too tall', 'Grinning at a guard', 'Unlicensed sneaking', 'Heavy breathing', 'Walking like a giraffe'];
const WHY = { jolt: 'moved too fast', tilt: 'tipped the tray', moved: 'moved on red' };
const el = (tag, className, parent, text) => { const e = document.createElement(tag); if (className) e.className = className; if (text !== undefined) e.textContent = text; parent?.append(e); return e; };

// Little pictures for the instructions, drawn in the current text color.
const svg = (body) => `<svg viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
export const ICONS = {
  flat: svg('<path d="M14 26h30l8 10H22z"/><path d="M22 41h30"/><path d="M8 50c8 0 12 6 22 6s16-6 26-6"/><path d="M33 9v10M22 13l3 8M44 13l-3 8"/>'),
  creep: svg('<path d="M20 30c-6 0-8-8-7-14s5-9 9-8 6 6 5 12-3 10-7 10z"/><path d="M18 37c4-2 8-1 9 2s-1 6-5 6-6-5-4-8z"/><path d="M44 42c6 0 8-8 7-14s-5-9-9-8-6 6-5 12 3 10 7 10z"/><path d="M46 49c-4-2-8-1-9 2s1 6 5 6 6-5 4-8z"/>'),
  freeze: svg('<path d="M32 6v52M9 19l46 26M55 19L9 45"/><path d="M24 10l8 7 8-7M24 54l8-7 8 7M9 29l9-3-2-10M55 35l-9 3 2 10M55 29l-9-3 2-10M9 35l9 3-2 10"/>'),
  lift: svg('<path d="M32 54V18M18 30l14-14 14 14"/><path d="M14 8h36"/>'),
  gem: svg('<path d="M18 12h28l12 14-26 30L6 26z"/><path d="M6 26h52M24 26l8 28M40 26l-8 28M18 12l6 14 8-14 8 14 6-14"/>'),
  still: svg('<circle cx="32" cy="32" r="24"/><path d="M20 32h24"/><circle cx="32" cy="32" r="5"/>'),
  phone: svg('<rect x="19" y="6" width="26" height="52" rx="6"/><path d="M28 50h8"/>'),
  bell: '<svg viewBox="0 0 64 64" fill="currentColor" aria-hidden="true"><path d="M32 6a4 4 0 0 1 4 4v1.400c9 2 14 9 14 19v11l5 7a3 3 0 0 1-2.4 5H11.400A3 3 0 0 1 9 48.400l5-7v-11c0-10 5-17 14-19V10a4 4 0 0 1 4-4zM25 56h14a7 7 0 0 1-14 0z"/></svg>',
};
const RULES = [
  ['flat', 'Hold it flat', 'Phone on your palm, screen up, like a tray of full glasses.'],
  ['creep', 'Creep', 'Walk softly. Your thief only moves while you move gently.'],
  ['freeze', 'Freeze on red', 'When the room turns red, stop dead. Even your feet.'],
];

export function loadStyle() {
  if (document.querySelector('#heist-style')) return Promise.resolve();
  return new Promise((done) => { const link = el('link'); Object.assign(link, { id: 'heist-style', rel: 'stylesheet', href: '/tv/games/laser-heist/heist.css', onload: done, onerror: done }); document.head.append(link); });
}

export function createScreen(frame, canvas) {
  const root = el('div', '', null); root.id = 'heist';
  frame.insertBefore(root, frame.querySelector('#hud'));
  el('div', 'shadow', root);
  const top = el('div', 'bar top', root), bottom = el('div', 'bar bottom', root);
  const red = el('div', 'red', root), word = el('div', 'word', root), bells = el('div', 'bells', root), goal = el('div', 'goal', root), room = el('div', 'room', root), way = el('div', 'way', root), clock = el('div', 'clock', root);
  const brief = el('div', 'brief', root), phones = el('div', 'phones', root), chapter = el('div', 'chapter', root), story = el('div', 'story', root), paper = el('div', 'paper', root), vesper = el('div', 'vesper', root), cctv = el('div', 'cctv', root), mugs = el('div', 'mugs', root), shade = el('div', 'shade', root);
  const hidden = [word, bells, goal, room, way, clock, brief, phones, chapter, story, paper, vesper, cctv, mugs];
  for (const e of hidden) e.hidden = true;

  // How to play, shown while the phones are being answered.
  const cards = el('div', 'cards', brief);
  RULES.forEach(([icon, name, text], i) => { const c = el('div', 'card', cards); el('em', '', c, String(i + 1)); el('i', '', c).innerHTML = ICONS[icon]; el('b', '', c, name); el('span', '', c, text); });
  const foot = el('p', '', brief); el('i', '', foot).innerHTML = ICONS.bell; el('span', '', foot, 'You share 3 alarms in every room. A jolt or a tipped phone uses one.');

  el('small', '', bells, 'Alarms'); const bellRow = el('div', '', bells);
  const goalIcon = el('i', '', goal), goalWords = el('div', '', goal), goalRoom = el('small', '', goalWords), goalText = el('span', '', goalWords);
  const wayName = el('small', '', way), track = el('div', 'track', way), fill = el('i', 'fill', track), wayEnd = el('b', '', way);
  const roomName = el('span', '', room), roomNote = el('small', '', room);
  const face = el('div', 'face', vesper), words = el('div', '', vesper), who = el('b', '', words, 'Vesper'), wave = el('u', '', who), said = el('span', '', words);
  face.innerHTML = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M32 8c13 0 21 10 21 24 0 8 2 14 6 18-6 3-12 2-15-2-3 6-8 10-12 10s-9-4-12-10c-3 4-9 5-15 2 4-4 6-10 6-18C11 18 19 8 32 8z" fill="#2a1d3f"/><path d="M18 31c4-5 10-4 14 0 4-4 10-5 14 0-1 7-6 9-10 8-2-1-3-3-4-3s-2 2-4 3c-4 1-9-1-10-8z" fill="#e9b44c"/><ellipse cx="25" cy="33" rx="3.600" ry="2.200" fill="#fff"/><ellipse cx="39" cy="33" rx="3.600" ry="2.200" fill="#fff"/><path d="M26 47q6 4 12 0" stroke="#c2304a" stroke-width="3.400" fill="none" stroke-linecap="round"/></svg>';
  for (let i = 0; i < 5; i++) el('i', '', wave);
  el('div', 'roll', cctv); el('div', 'rec', cctv, 'REC'); const when = el('div', 'when', cctv), mark = el('div', 'mark', cctv), blame = el('div', 'who', cctv), name = el('b', '', blame), why = el('span', '', blame);
  let hush = null, used = 0, storyText = null, goalKey = '';

  const api = {
    say(line) {
      const text = LINES[line]?.text ?? line;
      clearTimeout(hush);
      said.replaceChildren(...text.split(' ').flatMap((w) => [el('span', '', null, w), ' ']));
      vesper.hidden = false;
      gsap.killTweensOf([vesper, ...said.children]);
      gsap.fromTo(vesper, { y: 60, opacity: 0 }, { y: 0, opacity: 1, duration: 0.35, ease: 'back.out(1.6)' });
      gsap.fromTo(said.children, { opacity: 0, y: 10 }, { opacity: 1, y: 0, duration: 0.18, stagger: 0.055, delay: 0.1 });
      hush = setTimeout(() => { vesper.hidden = true; }, api.length(line) * 1000);
    },
    length: (line) => Math.max(1.6, (LINES[line]?.text ?? line).split(' ').length * 0.36 + 1.6),
    hush() { clearTimeout(hush); vesper.hidden = true; },
    red(on) { red.classList.toggle('on', on); root.classList.toggle('danger', on); },
    word(text) { if (word.textContent === text && !word.hidden) return; word.hidden = !text; word.textContent = text ?? ''; if (text) gsap.fromTo(word, { scale: 1.7, opacity: 0 }, { scale: 1, opacity: 1, duration: 0.4, ease: 'elastic.out(1, .55)' }); },
    bells(spent, total) {
      bells.hidden = false;
      while (bellRow.children.length < total) el('i', '', bellRow).innerHTML = ICONS.bell;
      while (bellRow.children.length > total) bellRow.lastChild.remove();
      [...bellRow.children].forEach((b, i) => { b.classList.toggle('on', i < spent); if (i < spent && i >= used) gsap.fromTo(b, { rotation: -34, scale: 1.8 }, { rotation: 0, scale: 1, duration: 1.1, ease: 'elastic.out(1.2, .25)', transformOrigin: '50% 0%' }); });
      used = spent;
    },
    // What to do right now, always in the same corner.
    goal(where, text, icon) {
      goal.hidden = !text;
      const key = `${where}|${text}`;
      if (!text || key === goalKey) return;
      goalKey = key; goalRoom.textContent = where ?? ''; goalText.textContent = text; goalIcon.innerHTML = ICONS[icon] ?? '';
      gsap.fromTo(goal, { x: 80, opacity: 0 }, { x: 0, opacity: 1, duration: 0.45, ease: 'power3.out' });
    },
    room(text, note) { room.hidden = !text; roomName.textContent = text ?? ''; roomNote.textContent = note ?? ''; },
    // How far everyone is. dots: [{ color, at: 0 to 1, safe }]. total fills the bar.
    way(label, end, total, dots = []) {
      way.hidden = label === null;
      if (label === null) return;
      if (wayName.textContent !== label) wayName.textContent = label;
      if (wayEnd.textContent !== end) wayEnd.textContent = end;
      fill.style.transform = `scaleX(${total.toFixed(3)})`;
      while (track.children.length < dots.length + 1) el('u', '', track);
      while (track.children.length > dots.length + 1) track.lastChild.remove();
      dots.forEach((d, i) => { const u = track.children[i + 1]; u.style.left = `${(d.at * 100).toFixed(1)}%`; u.style.background = d.color; u.classList.toggle('safe', Boolean(d.safe)); });
    },
    clock(seconds) { clock.hidden = seconds === null; if (seconds === null) return; const text = String(Math.ceil(seconds)); if (clock.textContent === text) return; clock.textContent = text; clock.classList.toggle('late', seconds <= 10); if (seconds <= 10) gsap.fromTo(clock, { scale: 1.4 }, { scale: 1, duration: 0.4 }); },
    bars(on) { gsap.to(top, { yPercent: on ? 0 : -100, duration: 0.6, ease: 'power3.inOut', overwrite: true }); gsap.to(bottom, { yPercent: on ? 0 : 100, duration: 0.6, ease: 'power3.inOut', overwrite: true }); },
    // The card at the start of each room.
    chapter(number, title, note, icon) {
      gsap.killTweensOf(chapter); chapter.hidden = false; chapter.style.opacity = 1; chapter.replaceChildren();
      const small = el('small', '', chapter, number), heading = el('h2', '', chapter), rule = el('i', 'rule', chapter), line = el('p', '', chapter);
      for (const [i, w] of title.split(' ').entries()) { if (i) heading.append(' '); const bit = el('span', '', heading); for (const letter of w) el('span', '', bit, letter); }
      el('i', '', line).innerHTML = ICONS[icon] ?? ''; el('span', '', line, note);
      gsap.from(small, { opacity: 0, letterSpacing: '1.4em', duration: 0.9, ease: 'power3.out' });
      gsap.from(heading.querySelectorAll('span span'), { opacity: 0, y: 70, rotation: 8, duration: 0.5, stagger: 0.035, ease: 'back.out(1.8)' });
      gsap.from(rule, { scaleX: 0, duration: 0.8, delay: 0.25, ease: 'power3.inOut' });
      gsap.from(line, { opacity: 0, y: 30, duration: 0.5, delay: 0.55, ease: 'power3.out' });
    },
    dropChapter() { if (chapter.hidden) return; gsap.to(chapter, { opacity: 0, y: -40, duration: 0.4, onComplete: () => { chapter.hidden = true; gsap.set(chapter, { y: 0 }); } }); },
    brief(on) {
      if (on === !brief.hidden) return;
      brief.hidden = !on;
      if (!on) return;
      gsap.fromTo(cards.children, { y: -340, rotation: (i) => (i - 1) * 9 }, { y: 0, rotation: (i) => (i - 1) * 1.2, duration: 0.7, stagger: 0.18, ease: 'back.out(1.25)' });
      gsap.fromTo(foot, { opacity: 0 }, { opacity: 1, duration: 0.6, delay: 0.8 });
    },
    // The opening story, one sentence at a time.
    story(text) {
      if (text === storyText) return;
      storyText = text; story.hidden = !text;
      if (!text) return;
      story.replaceChildren(...text.split(' ').flatMap((w) => [el('span', '', null, w), ' ']));
      gsap.from(story.children, { opacity: 0, y: 24, filter: 'blur(8px)', duration: 0.5, stagger: 0.09, ease: 'power2.out' });
    },
    // list: [{ name, color, note, in }] while everyone answers their phone
    phones(list) {
      phones.hidden = !list;
      if (!list) return;
      while (phones.children.length < list.length) { const d = el('div', '', phones); el('i', '', d).innerHTML = ICONS.phone; el('b', '', d); el('span', '', d); }
      while (phones.children.length > list.length) phones.lastChild.remove();
      list.forEach((p, i) => { const d = phones.children[i]; d.style.setProperty('--me', p.color); d.classList.toggle('in', p.in); d.classList.toggle('ringing', p.note === 'Ringing'); d.children[1].textContent = p.name; d.children[2].textContent = p.note; });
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
      mugs.replaceChildren(); el('h3', '', mugs, 'City police, night shift');
      const row = el('div', 'row', mugs); row.style.setProperty('--n', across);
      const start = Math.floor(Math.random() * CHARGES.length);
      list.forEach((p, i) => {
        const m = el('div', 'mug', row); m.style.setProperty('--me', p.color);
        if (p.picture) { const img = el('img', '', m); img.src = p.picture; img.alt = ''; }
        const d = el('div', '', m); el('b', '', d, p.name); el('span', '', d, p.alarms ? `${p.alarms} ${p.alarms === 1 ? 'alarm' : 'alarms'}` : CHARGES[(start + i) % CHARGES.length]);
        const flash = el('u', '', m), delay = 0.25 + i * 0.16;
        gsap.fromTo(m, { y: -900, rotation: (i % 2 ? 1 : -1) * 22 }, { y: 0, rotation: (i % 2 ? 1 : -1) * (1.2 + (i % 3)), duration: 0.55, delay, ease: 'back.out(1.3)' });
        gsap.fromTo(flash, { opacity: 0 }, { opacity: 0.85, duration: 0.08, delay: delay + 0.5, yoyo: true, repeat: 1 });
      });
      const stamp = el('div', 'stamp', mugs, heading);
      const slam = 0.9 + list.length * 0.16; // it lands in the middle, then moves aside so the faces can be seen
      gsap.fromTo(stamp, { scale: 4, opacity: 0, rotation: -28, left: '50%', top: '46%' }, { scale: 1, opacity: 1, rotation: -11, duration: 0.3, delay: slam, ease: 'power4.in' });
      gsap.to(stamp, { scale: 0.42, rotation: 9, left: '87%', top: '10%', duration: 0.55, delay: slam + 1.1, ease: 'power3.inOut' });
    },
    // Tomorrow's front page. rows: [{ name, color, picture, note }]
    newspaper(rows) {
      paper.hidden = !rows;
      frame.classList.toggle('printed', Boolean(rows)); // name tags would float over the front page
      if (!rows) return;
      paper.classList.toggle('many', rows.length > 5);
      paper.replaceChildren();
      el('h4', '', paper, 'The Midnight Gazette'); el('div', 'dateline', paper, 'Late edition  ·  Weather: suddenly bright');
      el('h3', '', paper, 'The light is home');
      el('p', '', paper, 'Village glows again. Collector "beside himself". Police have no suspects, apart from these:');
      const list = el('div', 'suspects', paper);
      for (const p of rows) { const d = el('div', '', list); d.style.setProperty('--me', p.color); if (p.picture) { const img = el('img', '', d); img.src = p.picture; img.alt = ''; } const t = el('section', '', d); el('b', '', t, p.name); el('span', '', t, p.note); }
      gsap.fromTo(paper, { scale: 0.05, rotation: -720, opacity: 0 }, { scale: 1, rotation: -2, opacity: 1, duration: 1.1, ease: 'power3.out' });
      gsap.from(list.children, { opacity: 0, x: -40, duration: 0.4, stagger: 0.12, delay: 1 });
    },
    dark(on, seconds = 0.4) { gsap.killTweensOf(shade); if (!seconds) gsap.set(shade, { opacity: on ? 1 : 0 }); else gsap.to(shade, { opacity: on ? 1 : 0, duration: seconds }); },
    clear() { api.footage(false); api.red(false); api.hush(); api.bars(false); for (const e of hidden) e.hidden = true; frame.classList.remove('printed'); storyText = null; goalKey = ''; used = 0; },
    dispose() { clearTimeout(hush); canvas.classList.remove('footage'); frame.classList.remove('watching', 'printed'); gsap.killTweensOf([shade, vesper, top, bottom, chapter, paper]); root.remove(); },
  };
  gsap.set(top, { yPercent: -100 }); gsap.set(bottom, { yPercent: 100 });
  return api;
}
