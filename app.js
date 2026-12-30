'use strict';
// All data lives in localStorage on this device. Nothing is sent anywhere.
// courses: [{id, name, rolls: [string], days: {'YYYY-MM-DD': {mode:'A'|'P', tapped:[], rolls:[]}}}]
// mode = what a tapped roll number means; every untapped one is the opposite.
const KEY = 'ccoew-attendance';
const app = document.getElementById('app');
let db = { mode: 'A', courses: [] };
try { db = JSON.parse(localStorage.getItem(KEY)) || db; } catch {}

function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); }
  catch { alert('Could not save: storage is full or blocked.'); }
}

function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k in n) n[k] = v; else n.setAttribute(k, v);
  }
  n.append(...kids);
  return n;
}

function today() {
  const d = new Date();
  const p = x => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

// "1-60, 65" or "UCE001-UCE060": expands ranges, keeps prefixes and leading zeros.
function parseRolls(text) {
  const out = new Set();
  for (const t of text.replace(/\s*[-–]\s*/g, '-').split(/[\s,;]+/).filter(Boolean)) {
    const m = t.match(/^(.*?)(\d+)-(.*?)(\d+)$/);
    const a = m && +m[2], b = m && +m[4];
    if (m && (m[3] === '' || m[3] === m[1]) && b >= a && b - a < 500) {
      for (let i = a; i <= b; i++) out.add(m[1] + String(i).padStart(m[2].length, '0'));
    } else out.add(t);
  }
  return [...out];
}

// Long roll numbers show only their last digits when those are still unique.
function labels(rolls) {
  if (rolls.every(r => r.length <= 4)) return rolls;
  for (let n = 2; n <= 6; n++) {
    const s = rolls.map(r => r.slice(-n));
    if (new Set(s).size === s.length) return s;
  }
  return rolls;
}

const isPresent = (day, roll) => day.tapped.includes(roll) === (day.mode === 'P');
const countPresent = day => day.rolls.filter(r => isPresent(day, r)).length;
const go = hash => { location.hash = hash; };

function home() {
  const list = db.courses.map(c => {
    const d = c.days[today()];
    return el('button', { className: 'course', onclick: () => go('c/' + c.id) },
      el('span', {}, c.name),
      el('small', {}, d ? `✓ ${countPresent(d)}/${d.rolls.length} today` : `${c.rolls.length} students`));
  });
  app.replaceChildren(
    el('header', {}, el('h1', {}, 'Courses'),
      ...(db.courses.some(c => Object.keys(c.days).length)
        ? [el('button', { className: 'link', onclick: () => shareCsv('attendance', allCsv()) }, 'Export all')] : [])),
    el('main', {}, ...(list.length ? list : [el('p', { className: 'empty' }, 'Add your first course to begin.')])),
    el('div', { className: 'foot' }, el('button', { className: 'main wide', onclick: () => go('new') }, 'Add course')));
}

function attendance(c, date) {
  const saved = c.days[date];
  // A past day keeps the class list it was taken with.
  const rolls = saved && date !== today() ? saved.rolls : c.rolls;
  const day = saved || { mode: db.mode, tapped: [], rolls };
  const names = labels(rolls);
  const commit = () => { day.rolls = rolls; c.days[date] = day; save(); };

  const count = el('span', { 'aria-live': 'polite' });
  const cells = rolls.map((r, i) => el('button', {
    className: 'cell',
    onclick: () => {
      day.tapped = day.tapped.includes(r) ? day.tapped.filter(x => x !== r) : [...day.tapped, r];
      commit(); paint();
    }
  }, names[i]));
  const modes = [['A', 'Tap = absent'], ['P', 'Tap = present']].map(([m, text]) =>
    el('button', {
      'data-m': m,
      onclick: () => {
        day.mode = db.mode = m;
        if (c.days[date]) commit(); else save();
        paint();
      }
    }, text));

  function paint() {
    let n = 0;
    rolls.forEach((r, i) => {
      const p = isPresent(day, r);
      n += p;
      cells[i].classList.toggle('absent', !p);
      cells[i].setAttribute('aria-label', `${r} ${p ? 'present' : 'absent'}`);
    });
    modes.forEach(b => b.setAttribute('aria-pressed', b.dataset.m === day.mode));
    count.textContent = `${n} present, ${rolls.length - n} absent`;
  }
  paint();

  app.replaceChildren(
    el('header', {},
      el('button', { className: 'back', 'aria-label': 'Back', onclick: () => go('') }, '‹'),
      el('h1', {}, c.name),
      el('button', { className: 'link', onclick: () => go('e/' + c.id) }, 'Edit')),
    el('div', { className: 'bar' }, count,
      el('input', { type: 'date', value: date, max: today(), 'aria-label': 'Date',
        onchange: e => attendance(c, e.target.value || today()) })),
    el('main', {}, el('div', { className: 'grid' }, ...cells)),
    el('div', { className: 'foot' },
      el('div', { className: 'toggle', role: 'group', 'aria-label': 'What a tap means' }, ...modes),
      el('button', { className: 'main', onclick: () => { commit(); go(''); } }, 'Done')));
}

function edit(c) {
  const name = el('input', { value: c ? c.name : '', required: true, autocomplete: 'off' });
  const rolls = el('textarea', { rows: 5, required: true, value: c ? c.rolls.join(', ') : '', placeholder: '1-60, 65, 71', autocapitalize: 'off', spellcheck: false });
  const form = el('form', {
    id: 'f',
    onsubmit: e => {
      e.preventDefault();
      const n = name.value.trim(), r = parseRolls(rolls.value);
      if (!n || !r.length) return alert('Enter a course name and at least one roll number.');
      if (c) {
        c.name = n; c.rolls = r;
        if (c.days[today()]) c.days[today()].rolls = r;
      } else db.courses.push({ id: Date.now().toString(36), name: n, rolls: r, days: {} });
      save();
      go(c ? 'c/' + c.id : '');
    }
  }, el('label', {}, 'Course name', name), el('label', {}, 'Roll numbers (ranges are fine)', rolls));

  const extra = c ? [
    el('button', { className: 'link', onclick: () => shareCsv(c.name, toCsv(c)) }, 'Export CSV'),
    el('button', { className: 'link danger', onclick: () => {
      if (!confirm(`Delete ${c.name} and all its attendance?`)) return;
      db.courses = db.courses.filter(x => x !== c); save(); go('');
    } }, 'Delete course')] : [];
  app.replaceChildren(
    el('header', {},
      el('button', { className: 'back', 'aria-label': 'Back', onclick: () => go(c ? 'c/' + c.id : '') }, '‹'),
      el('h1', {}, c ? 'Edit course' : 'New course')),
    el('main', {}, form, ...extra),
    el('div', { className: 'foot' }, el('button', { className: 'main wide', type: 'submit' }, 'Save')));
  app.querySelector('.foot button').setAttribute('form', 'f');
}

const csv = rows => rows.map(row => row.map(s =>
  /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s).join(',')).join('\r\n');

// Every course and every day, one line per student per day.
function allCsv() {
  return csv([['Course', 'Date', 'Roll', 'Status'], ...db.courses.flatMap(c =>
    Object.keys(c.days).sort().flatMap(d => c.days[d].rolls.map(r =>
      [c.name, d, r, isPresent(c.days[d], r) ? 'P' : 'A'])))]);
}

// One course as a register: students down, dates across.
function toCsv(c) {
  const dates = Object.keys(c.days).sort();
  const all = [...new Set([...c.rolls, ...dates.flatMap(d => c.days[d].rolls)])];
  return csv([['Roll', ...dates], ...all.map(r => [r, ...dates.map(d =>
    c.days[d].rolls.includes(r) ? (isPresent(c.days[d], r) ? 'P' : 'A') : '')])]);
}

async function shareCsv(name, text) {
  const file = new File([text], `${name.replace(/[^\w-]+/g, '_')}_${today()}.csv`, { type: 'text/csv' });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { return await navigator.share({ files: [file] }); }
    catch (e) { if (e.name === 'AbortError') return; }
  }
  const url = URL.createObjectURL(file);
  el('a', { href: url, download: file.name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function route() {
  const [page, id] = location.hash.slice(1).split('/');
  const c = db.courses.find(x => x.id === id);
  if (page === 'new') edit();
  else if (page === 'c' && c) attendance(c, today());
  else if (page === 'e' && c) edit(c);
  else home();
  shownOn = today();
  scrollTo(0, 0);
}
// If the app was left open overnight, move to the new day when it is reopened.
let shownOn;
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && shownOn !== today() && !/^#(new|e)/.test(location.hash)) route();
});
addEventListener('hashchange', route);
route();

if (navigator.storage && navigator.storage.persist) navigator.storage.persist();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
