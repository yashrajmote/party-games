// Flat graphics on top of the 3D picture: scoreboard, messages, big names and the screen wipe.
// Names go here rather than in 3D letters, so every alphabet and emoji works.
import gsap from 'gsap';

const el = (tag, className, parent, text) => {
  const e = document.createElement(tag);
  e.className = className;
  if (text !== undefined) e.textContent = text;
  parent?.append(e);
  return e;
};

export function createHud(box) {
  const board = el('div', 'board', box), corner = el('div', 'corner', box), warn = el('div', 'warn', box);
  const toasts = el('div', 'toasts', box), big = el('div', 'huge', box), help = el('div', 'help', box);
  const wipes = ['wipe one', 'wipe two'].map((c) => el('div', c, box));
  const title = el('b', '', wipes[1]);
  const strip = el('div', 'strip', box), table = el('div', 'results', box), prize = el('div', 'prize', box), heads = new Map();
  const chips = new Map();
  corner.hidden = warn.hidden = help.hidden = big.hidden = strip.hidden = table.hidden = prize.hidden = true;

  const api = {
    // list: [{ id, name, color, picture, wins, afloat }]. A note, such as '2nd', replaces the row of dots.
    scores(list, need) {
      board.classList.toggle('many', list.length > 8);
      for (const [id, c] of chips) if (!list.some((p) => p.id === id)) { c.box.remove(); chips.delete(id); }
      for (const p of list) {
        let c = chips.get(p.id);
        if (!c) {
          c = { box: el('div', 'chip', board), wins: 0 };
          c.face = el('img', '', c.box); c.face.alt = '';
          const words = el('div', '', c.box);
          c.name = el('b', '', words); c.pips = el('div', 'pips', words); c.note = el('span', 'note', words);
          chips.set(p.id, c);
          gsap.from(c.box, { y: -160, duration: 0.6, delay: chips.size * 0.05, ease: 'back.out(1.5)' });
        }
        c.box.style.setProperty('--me', p.color);
        c.box.classList.toggle('sunk', !p.afloat);
        c.name.textContent = p.name;
        if (p.picture && c.face.src !== p.picture) c.face.src = p.picture;
        c.pips.hidden = p.note !== undefined; c.note.hidden = p.note === undefined;
        if (p.note !== undefined) { if (c.note.textContent !== p.note) c.note.textContent = p.note; continue; }
        while (c.pips.children.length < need) el('i', '', c.pips);
        while (c.pips.children.length > need) c.pips.lastChild.remove();
        [...c.pips.children].forEach((pip, i) => pip.classList.toggle('on', i < p.wins));
        if (p.wins > c.wins) {
          gsap.fromTo(c.pips.children[p.wins - 1], { scale: 5 }, { scale: 1, duration: 0.7, ease: 'bounce.out' });
          gsap.fromTo(c.box, { scale: 1.25 }, { scale: 1, duration: 0.8, ease: 'elastic.out(1, 0.4)' });
        }
        c.wins = p.wins;
      }
    },
    corner(text) { corner.textContent = text ?? ''; corner.hidden = !text; },
    toast(text, color = '#fff6e3') {
      const t = el('div', 'toast', toasts, text);
      t.style.setProperty('--me', color);
      while (toasts.children.length > 3) toasts.firstChild.remove();
      gsap.from(t, { y: 60, scale: 0.4, opacity: 0, duration: 0.45, ease: 'back.out(2)' });
      gsap.to(t, { opacity: 0, y: -20, duration: 0.3, delay: 2.4, onComplete: () => t.remove() });
    },
    warn(text) {
      warn.hidden = !text;
      if (text && warn.textContent !== text) { warn.textContent = text; gsap.fromTo(warn, { scale: 1.5, x: 0, xPercent: -50 }, { scale: 1, x: 0, xPercent: -50, duration: 0.5, ease: 'elastic.out(1, 0.4)' }); }
      if (!text) warn.textContent = '';
    },
    // A giant name, letter by letter.
    big(name, { line = '', color = '#ffc21f', low = false } = {}) {
      gsap.killTweensOf(big.querySelectorAll('*'));
      big.replaceChildren();
      big.hidden = !name;
      if (!name) return;
      big.classList.toggle('low', low);
      big.style.setProperty('--me', color);
      const row = el('div', 'name', big), letters = [...new Intl.Segmenter().segment(name)].map((s) => el('span', '', row, s.segment === ' ' ? '\u00a0' : s.segment));
      gsap.from(letters, { y: 240, scale: 0.2, rotation: (i) => (i % 2 ? 40 : -40), opacity: 0, duration: 0.8, stagger: 0.045, ease: 'elastic.out(1, 0.55)' });
      gsap.to(letters, { y: -16, duration: 0.5, stagger: { each: 0.07, repeat: -1, yoyo: true }, delay: 1, ease: 'sine.inOut' });
      if (line) gsap.from(el('p', '', big, line), { scale: 0, duration: 0.5, delay: 0.45, ease: 'back.out(2)' });
    },
    help(steps) { // [[title, text], ...]
      help.hidden = !steps;
      if (!steps) return;
      help.replaceChildren(...steps.map(([a, b, color]) => { const d = el('div', '', null); d.style.setProperty('--me', color); el('b', '', d, a); el('span', '', d, b); return d; }));
      gsap.from(help.children, { y: 300, duration: 0.7, stagger: 0.12, delay: 0.4, ease: 'back.out(1.4)' });
    },
    // How far along everyone is. list: [{ id, color, picture }], then along(id, 0 to 1).
    strip(list) {
      strip.hidden = !list;
      for (const [id, h] of heads) if (!list?.some((p) => p.id === id)) { h.remove(); heads.delete(id); }
      for (const p of list ?? []) {
        if (!heads.has(p.id)) heads.set(p.id, el('img', '', strip));
        const h = heads.get(p.id); h.alt = '';
        h.style.setProperty('--me', p.color);
        if (p.picture && h.src !== p.picture) h.src = p.picture;
      }
    },
    along(id, part, place) { const h = heads.get(id); if (h) { h.style.left = `${(Math.min(1, Math.max(0, part)) * 100).toFixed(2)}%`; h.style.zIndex = 99 - place; } },
    // The table after a race. rows: [{ id, place, name, color, picture, gain, points }]. Leave points out to keep them secret.
    results(title, rows) {
      table.hidden = !rows;
      if (!rows) return;
      table.classList.toggle('two', rows.length > 8);
      table.style.setProperty('--rows', Math.ceil(rows.length / (rows.length > 8 ? 2 : 1)));
      const list = el('div', 'rows', null);
      for (const r of rows) {
        const d = el('div', 'row', list), face = el('img', '', null);
        d.dataset.id = r.id;
        d.style.setProperty('--me', r.color);
        el('i', '', d, r.place); d.append(face); face.alt = ''; if (r.picture) face.src = r.picture;
        el('b', '', d, r.name); el('em', '', d, `+${r.gain}`); el('strong', '', d, r.points ?? '');
      }
      table.replaceChildren(el('h3', '', null, title), list);
      gsap.from(table, { scale: 0.7, opacity: 0, duration: 0.45, ease: 'back.out(1.6)' });
      gsap.from(list.children, { x: -500, opacity: 0, duration: 0.5, stagger: 0.09, delay: 0.15, ease: 'back.out(1.3)' });
      gsap.from(table.querySelectorAll('em'), { scale: 0, duration: 0.4, stagger: 0.09, delay: 0.55, ease: 'back.out(3)' });
    },
    // The same table in a new order. Rows glide to their new places.
    reorder(title, ids) {
      const list = table.querySelector('.rows'), rows = new Map([...(list?.children ?? [])].map((d) => [d.dataset.id, { d, x: d.offsetLeft, y: d.offsetTop }]));
      if (table.hidden || !rows.size) return;
      table.querySelector('h3').textContent = title;
      const moved = ids.map((id) => rows.get(id)).filter(Boolean);
      moved.forEach(({ d }, i) => { list.append(d); d.firstChild.textContent = i + 1; });
      for (const { d, x, y } of moved) gsap.fromTo(d, { x: x - d.offsetLeft, y: y - d.offsetTop }, { x: 0, y: 0, duration: 0.8, ease: 'back.inOut(1.1)' });
      gsap.to(table.querySelectorAll('em'), { opacity: 0, duration: 0.3 });
      gsap.fromTo(table.querySelectorAll('strong'), { scale: 1.7 }, { scale: 1, duration: 0.6, delay: 0.7, ease: 'elastic.out(1, 0.5)' });
    },
    // A funny award: first only the title, then again with who gets it: { name, color, picture, line }.
    award(title, who) {
      prize.hidden = !title;
      if (!title) return;
      const card = el('div', 'card', null), face = who?.picture ? el('img', '', card) : el('i', '', card, who ? '' : '?'), words = el('div', '', card);
      if (who?.picture) { face.alt = ''; face.src = who.picture; }
      if (who) card.style.setProperty('--me', who.color);
      el('b', '', words, title);
      const row = el('p', '', words);
      if (who) { el('strong', '', row, who.name); el('span', '', row, who.line); } else el('span', '', row, 'goes to...');
      prize.replaceChildren(card);
      if (!who) gsap.from(card, { y: 260, duration: 0.45, ease: 'back.out(1.5)' });
      else { gsap.from(face, { scale: 0, rotation: -90, duration: 0.6, ease: 'back.out(2.2)' }); gsap.from(row, { x: 90, opacity: 0, duration: 0.35, ease: 'back.out(1.6)' }); gsap.fromTo(card, { scale: 1.08 }, { scale: 1, duration: 0.5, ease: 'elastic.out(1, 0.5)' }); }
    },
    clear() {
      for (const c of chips.values()) c.box.remove();
      chips.clear(); toasts.replaceChildren();
      api.big(null); api.warn(null); api.help(null); api.corner(null); api.strip(null); api.results(null); api.award(null);
    },
    // Covers the screen, does the work behind it, then opens up again.
    async wipe(text, work, opening) {
      title.textContent = text;
      const set = (name, v) => wipes.forEach((w, i) => w.style.setProperty(name, `${Math.max(0, v - i * 14)}%`));
      const run = (name, from, to, ease) => new Promise((done) => { const o = { v: from }; gsap.to(o, { v: to, duration: 0.6, ease, onUpdate: () => set(name, o.v), onComplete: done }); });
      wipes.forEach((w) => { w.style.setProperty('--hole', '0%'); w.style.display = 'grid'; });
      const pop = gsap.fromTo(title, { scale: 0, rotation: -12 }, { scale: 1, rotation: -3, duration: 0.6, delay: 0.2, ease: 'back.out(2)' });
      await run('--cover', 0, 100, 'power2.in');
      try { await work(); await pop; await new Promise((done) => { setTimeout(done, 450); }); } finally {
        opening?.();
        gsap.to(title, { scale: 0, duration: 0.25, ease: 'back.in(2)' });
        const holes = (v) => wipes.forEach((w, i) => w.style.setProperty('--hole', `${Math.max(0, v - (1 - i) * 14)}%`));
        const o = { v: 0 };
        await new Promise((done) => { gsap.to(o, { v: 130, duration: 0.75, ease: 'power2.inOut', onUpdate: () => holes(o.v), onComplete: done }); });
        wipes.forEach((w) => { w.style.display = 'none'; w.style.setProperty('--cover', '0%'); });
      }
    },
  };
  return api;
}
