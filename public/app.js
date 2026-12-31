'use strict';

/* ═══════════════════════════════════════════════════════════════════
   Family Tree — app
   Tree layout, profiles, search, editing, timeline.
   Works two ways:
     • with the Express server  -> changes persist to public/family.json
     • on a plain static host   -> changes persist in this browser
   ═══════════════════════════════════════════════════════════════════ */

const CARD_W = 176;
const CARD_H = 96;
const MARRIAGE_GAP = 40;
const H_GAP = 28;
const V_GAP = 74;
const PAD = 52;

const LOCAL_KEY = 'family.tree.local';
const PRISTINE_KEY = 'family.tree.pristine';

const $  = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  meta: { title: 'Family Tree' },
  people: [],
  api: true,          // running against the Express API?
  localEdits: false,  // static mode with locally saved changes
  view: 'tree',
  query: '',
  gen: 'all',
  surname: 'all',
  collapsed: new Set(),
  scale: 1,
  selectedId: null,
  pos: new Map(),     // id -> { x, y }
  genOf: new Map(),
  genCount: 0
};

/* ─────────────────────────────────────────── small helpers */

const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

const byId = id => state.people.find(p => p.id === id) || null;
const childrenOf = id => state.people.filter(p => (p.parents || []).includes(id));

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* ignore */ } }
};

const initials = name => {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase();
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function fmtDate(d) {
  const s = String(d || '').trim();
  const m = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(s);
  if (!m) return s;
  if (!m[2]) return m[1];
  const mo = MONTHS[Number(m[2]) - 1] || m[2];
  return m[3] ? `${Number(m[3])} ${mo} ${m[1]}` : `${mo} ${m[1]}`;
}

function dateKey(d) {
  const m = /^(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(String(d || '').trim());
  if (!m) return '9999-99-99';
  return `${m[1]}-${(m[2] || '0').padStart(2, '0')}-${(m[3] || '0').padStart(2, '0')}`;
}

const yearOf = d => (String(d || '').match(/^\d{4}/) || [''])[0];

function years(p) {
  const b = yearOf(p.birth);
  const d = yearOf(p.death);
  if (b && d) return `${b} – ${d}`;
  if (b) return `${b} – present`;
  if (d) return `d. ${d}`;
  return '';
}

const genderClass = p => ['male', 'female', 'other'].includes(p.gender) ? `g-${p.gender}` : '';

function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toast._t);
  toast._t = setTimeout(() => { el.hidden = true; }, 2600);
}

/* ─────────────────────────────────────────── data access */

async function apiFetch(path, opts = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...opts
  });
  let body = null;
  try { body = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new Error((body && body.error) || `Request failed (${res.status})`);
  return body;
}

async function loadFamily() {
  // 1. Try the live API.
  try {
    const res = await fetch('api/family', { cache: 'no-store' });
    const data = await res.json();          // throws on a static 404/HTML page
    if (res.ok && Array.isArray(data.people)) {
      state.api = true;
      state.people = data.people;
      state.meta = data.meta || {};
      keepPristine();
      return;
    }
  } catch { /* fall through to static mode */ }

  // 2. Static hosting: published file + any edits saved in this browser.
  state.api = false;
  let published = { people: [] };
  try {
    const res = await fetch('family.json', { cache: 'no-store' });
    if (res.ok) published = await res.json();
  } catch { /* no file */ }

  keepPristine(published);

  const saved = store.get(LOCAL_KEY);
  if (saved) {
    try {
      const data = JSON.parse(saved);
      if (Array.isArray(data.people)) {
        state.people = data.people;
        state.meta = data.meta || published.meta || {};
        state.localEdits = true;
        return;
      }
    } catch { /* corrupt -> ignore */ }
  }
  state.people = Array.isArray(published.people) ? published.people : [];
  state.meta = published.meta || {};
}

/** Remember the originally published tree so it can be restored later. */
function keepPristine(fallback) {
  if (store.get(PRISTINE_KEY)) return;
  const src = fallback || { meta: state.meta, people: state.people };
  if (src && Array.isArray(src.people) && src.people.length) {
    store.set(PRISTINE_KEY, JSON.stringify(src));
  }
}

/** Push the in-memory tree back to wherever it lives. */
async function persist() {
  if (state.api) return;                    // server already wrote the file
  store.set(LOCAL_KEY, JSON.stringify({ meta: state.meta, people: state.people }));
  state.localEdits = true;
}

/** Save just the tree's title/description. */
async function saveMeta() {
  if (state.api) {
    await apiFetch('api/family', {
      method: 'PUT',
      body: JSON.stringify({ meta: state.meta, people: state.people })
    });
  } else {
    await persist();
  }
}

async function savePerson(person, id) {
  if (state.api) {
    if (id) await apiFetch(`api/people/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify(person) });
    else await apiFetch('api/people', { method: 'POST', body: JSON.stringify(person) });
    const fam = await apiFetch('api/family');
    state.people = fam.people;
    state.meta = fam.meta || state.meta;
  } else {
    if (id) {
      const existing = byId(id);
      if (existing) Object.assign(existing, person);
    } else {
      state.people.push({ id: uid(), ...person });
    }
    await persist();
  }
}

async function deletePerson(id) {
  if (state.api) {
    await apiFetch(`api/people/${encodeURIComponent(id)}`, { method: 'DELETE' });
    const fam = await apiFetch('api/family');
    state.people = fam.people;
    state.meta = fam.meta || state.meta;
  } else {
    state.people = state.people.filter(p => p.id !== id);
    state.people.forEach(p => {
      p.parents = (p.parents || []).filter(x => x !== id);
      p.spouses = (p.spouses || []).filter(x => x !== id);
    });
    await persist();
  }
  state.collapsed.delete(id);
}

async function replaceFamily(data) {
  if (state.api) {
    const fam = await apiFetch('api/family', { method: 'PUT', body: JSON.stringify(data) });
    state.people = fam.people;
    state.meta = fam.meta || {};
  } else {
    state.people = data.people || [];
    state.meta = data.meta || {};
    await persist();
  }
  state.collapsed.clear();
}

/* ─────────────────────────────────────────── generations */

function computeGens() {
  const gen = new Map();
  const visiting = new Set();

  const walk = id => {
    if (gen.has(id)) return gen.get(id);
    if (visiting.has(id)) return 0;          // data loop guard
    visiting.add(id);
    const person = byId(id);
    const parents = ((person && person.parents) || []).filter(byId);
    const value = parents.length ? Math.max(...parents.map(walk)) + 1 : 0;
    visiting.delete(id);
    gen.set(id, value);
    return value;
  };

  state.people.forEach(p => walk(p.id));
  state.genOf = gen;
  state.genCount = state.people.length ? Math.max(...gen.values()) + 1 : 0;
}

const surnameOf = p => {
  const parts = String(p.name || '').trim().split(/\s+/);
  return parts.length > 1 ? parts[parts.length - 1] : parts[0] || '';
};

function allSurnames() {
  const set = new Set(state.people.map(surnameOf).filter(Boolean));
  return [...set].sort((a, b) => a.localeCompare(b));
}

/* ─────────────────────────────────────────── filtering */

function filtersActive() {
  return Boolean(state.query.trim()) || state.gen !== 'all' || state.surname !== 'all';
}

function matchesPerson(p) {
  const q = state.query.trim().toLowerCase();
  if (q) {
    const hay = [
      p.name, p.bio, p.birthPlace, p.deathPlace, p.occupation,
      (p.events || []).map(e => e.label).join(' ')
    ].join(' ').toLowerCase();
    if (!hay.includes(q)) return false;
  }
  if (state.gen !== 'all' && String(state.genOf.get(p.id) ?? '') !== state.gen) return false;
  if (state.surname !== 'all' && surnameOf(p) !== state.surname) return false;
  return true;
}

function currentMatches() {
  if (!filtersActive()) return null;
  return new Set(state.people.filter(matchesPerson).map(p => p.id));
}

/* ─────────────────────────────────────────── tree layout */

function markSubtree(person, visited) {
  if (!person || visited.has(person.id)) return;
  visited.add(person.id);
  (person.spouses || []).map(byId).filter(Boolean).forEach(s => visited.add(s.id));
  childrenOf(person.id).forEach(c => markSubtree(c, visited));
}

function buildUnit(person, visited) {
  if (!person || visited.has(person.id)) return null;
  visited.add(person.id);

  const spouses = (person.spouses || []).map(byId).filter(s => s && s.id !== person.id);
  spouses.forEach(s => visited.add(s.id));
  const spouse = spouses[0] || null;

  const members = spouse ? [person, spouse] : [person];

  const childIds = [];
  members.forEach(m => childrenOf(m.id).forEach(c => {
    if (!visited.has(c.id) && !childIds.includes(c.id)) childIds.push(c.id);
  }));
  const childPeople = childIds.map(byId).filter(Boolean);

  let kids;
  if (state.collapsed.has(person.id)) {
    childPeople.forEach(c => markSubtree(c, visited));
    kids = [];
  } else {
    kids = childPeople.map(c => buildUnit(c, visited)).filter(Boolean);
  }

  return { primary: person, members, kids, childCount: childPeople.length };
}

function rootsFor() {
  const visited = new Set();
  const candidates = state.people.filter(p => !(p.parents || []).length);

  // A rootless person who married into a family that HAS parents should be
  // laid out from their spouse's side, otherwise the tree splits in two.
  const deferred = new Set(candidates.filter(p =>
    state.people.some(q => (q.spouses || []).includes(p.id) && (q.parents || []).length)
  ).map(p => p.id));

  const ordered = [
    ...candidates.filter(p => !deferred.has(p.id)),
    ...candidates.filter(p => deferred.has(p.id))
  ];

  const roots = [];
  ordered.forEach(p => {
    if (!visited.has(p.id)) roots.push(buildUnit(p, visited));
  });
  state.people.forEach(p => {                  // anything unreachable (bad data)
    if (!visited.has(p.id)) roots.push(buildUnit(p, visited));
  });
  return roots.filter(Boolean);
}

const membersWidth = u => u.members.length * CARD_W + (u.members.length - 1) * MARRIAGE_GAP;

function measure(u) {
  const mw = membersWidth(u);
  if (!u.kids.length) { u.width = mw; u.kidSpan = 0; return u.width; }
  u.kids.forEach(measure);
  u.kidSpan = u.kids.reduce((a, k) => a + k.width, 0) + H_GAP * (u.kids.length - 1);
  u.width = Math.max(mw, u.kidSpan);
  return u.width;
}

function place(u, left, depth) {
  u.depth = depth;
  u.y = PAD + depth * (CARD_H + V_GAP);

  const mw = membersWidth(u);
  const x = left + (u.width - mw) / 2;
  u.members.forEach((m, i) => {
    m._x = x + i * (CARD_W + MARRIAGE_GAP);
    m._y = u.y;
  });

  u.dropX = u.members.length > 1
    ? (u.members[0]._x + CARD_W + u.members[u.members.length - 1]._x) / 2
    : u.members[0]._x + CARD_W / 2;

  u.kidCenters = [];
  if (u.kids.length) {
    let cx = left + (u.width - u.kidSpan) / 2;
    u.kids.forEach(k => {
      place(k, cx, depth + 1);
      u.kidCenters.push(k.members[0]._x + CARD_W / 2);
      cx += k.width + H_GAP;
    });
  }
}

function collectLinks(units, out) {
  units.forEach(u => {
    if (u.members.length > 1) {
      const a = u.members[0], b = u.members[u.members.length - 1];
      out.push({
        d: `M ${a._x + CARD_W} ${a._y + CARD_H / 2} L ${b._x} ${b._y + CARD_H / 2}`,
        cls: 'marriage'
      });
    }
    if (u.kids.length && u.kidCenters.length) {
      const startY = u.members.length > 1 ? u.y + CARD_H / 2 : u.y + CARD_H;
      const barY = u.y + CARD_H + V_GAP / 2;
      const childY = u.y + CARD_H + V_GAP;
      const cs = u.kidCenters;

      out.push({ d: `M ${u.dropX} ${startY} L ${u.dropX} ${barY}` });

      const lo = Math.min(u.dropX, ...cs);
      const hi = Math.max(u.dropX, ...cs);
      if (hi > lo) out.push({ d: `M ${lo} ${barY} L ${hi} ${barY}` });

      cs.forEach(c => out.push({ d: `M ${c} ${barY} L ${c} ${childY}` }));
      collectLinks(u.kids, out);
    } else {
      collectLinks(u.kids, out);
    }
  });
}

/* ─────────────────────────────────────────── tree rendering */

function avatarHTML(p, cls = '') {
  const gc = genderClass(p);
  if (p.photo) {
    return `<span class="avatar ${gc} ${cls}"><img src="${esc(p.photo)}" alt="" loading="lazy"
      onerror="var box=this.parentNode;this.remove();box.textContent='${esc(initials(p.name))}'"></span>`;
  }
  return `<span class="avatar ${gc} ${cls}">${esc(initials(p.name))}</span>`;
}

function nodeHTML(p, kidCount, collapsed) {
  const meta = p.occupation || p.birthPlace || '';
  const kids = kidCount > 0
    ? `<button class="node-kids${collapsed ? ' is-collapsed' : ''}" data-kids="${esc(p.id)}"
         title="${collapsed ? 'Show' : 'Hide'} this branch">
         <span class="chev">▼</span>${kidCount}</button>`
    : '';
  return `
    <div class="node ${genderClass(p)}" data-id="${esc(p.id)}"
         style="left:${p._x}px;top:${p._y}px" role="button" tabindex="0"
         aria-label="${esc(p.name)}">
      ${avatarHTML(p)}
      <div class="node-body">
        <div class="node-name">${esc(p.name)}</div>
        <div class="node-years">${esc(years(p))}</div>
        ${meta ? `<div class="node-meta">${esc(meta)}</div>` : ''}
      </div>
      ${kids}
    </div>`;
}

function renderTree() {
  const roots = rootsFor();
  roots.forEach(measure);

  const contentW = roots.reduce((a, r) => a + r.width, 0) + H_GAP * Math.max(0, roots.length - 1);
  let cursor = PAD;
  roots.forEach(r => { place(r, cursor, 0); cursor += r.width + H_GAP; });

  const depthOf = u => (u.kids.length ? 1 + Math.max(...u.kids.map(depthOf)) : 0);
  const maxDepth = roots.length ? Math.max(...roots.map(depthOf)) : 0;
  const W = Math.max(contentW + PAD * 2, 400);
  const H = PAD * 2 + (maxDepth + 1) * CARD_H + maxDepth * V_GAP;

  const links = [];
  collectLinks(roots, links);

  $('#links').setAttribute('width', W);
  $('#links').setAttribute('height', H);
  $('#links').setAttribute('viewBox', `0 0 ${W} ${H}`);
  $('#links').innerHTML = links.map(l => `<path class="${l.cls}" d="${l.d}"/>`).join('');

  const units = [];
  (function flat(u) {
    if (!u) return;
    units.push(u);
    u.kids.forEach(flat);
  })(...roots);

  state.pos.clear();
  const nodesHTML = [];
  units.forEach(u => u.members.forEach(m => {
    state.pos.set(m.id, { x: m._x, y: m._y });
    nodesHTML.push(nodeHTML(m, u.primary.id === m.id ? u.childCount : 0,
      u.primary.id === m.id && state.collapsed.has(m.id)));
  }));

  $('#nodes').innerHTML = nodesHTML.join('');
  $('#canvas').style.width = W + 'px';
  $('#canvas').style.height = H + 'px';
  state.contentSize = { W, H };

  applyZoom();
  applyFilters();
}

/* ─────────────────────────────────────────── zoom / pan */

function applyZoom() {
  const c = state.contentSize;
  if (!c) return;
  $('#canvas').style.transform = `scale(${state.scale})`;
  $('#canvasWrap').style.width = Math.round(c.W * state.scale) + 'px';
  $('#canvasWrap').style.height = Math.round(c.H * state.scale) + 'px';
  $('#zoomLabel').textContent = Math.round(state.scale * 100) + '%';
}

function setZoom(next) {
  state.scale = Math.min(2, Math.max(0.25, Math.round(next * 100) / 100));
  applyZoom();
}

function fitTree() {
  const c = state.contentSize;
  const scroll = $('#treeScroll');
  if (!c || !scroll.clientWidth) return;
  setZoom(Math.min((scroll.clientWidth - 30) / c.W, (scroll.clientHeight - 30) / c.H, 1));
  scroll.scrollTo({ left: 0, top: 0 });
}

function centerOn(id) {
  const p = state.pos.get(id);
  const scroll = $('#treeScroll');
  if (!p || !scroll) return false;
  const s = state.scale;
  scroll.scrollTo({
    left: Math.max(0, (p.x + CARD_W / 2) * s - scroll.clientWidth / 2),
    top: Math.max(0, (p.y + CARD_H / 2) * s - scroll.clientHeight / 2),
    behavior: 'smooth'
  });
  return true;
}

/** Reveal someone who is hidden inside a collapsed branch. */
function expandTo(id) {
  const seen = new Set();
  const walk = personId => {
    if (seen.has(personId)) return;
    seen.add(personId);
    state.collapsed.delete(personId);
    const person = byId(personId);
    ((person && person.parents) || []).forEach(walk);
  };
  walk(id);
}

/* ─────────────────────────────────────────── filters UI */

function refreshFilterOptions() {
  const genSel = $('#genFilter');
  const curGen = state.gen;
  genSel.innerHTML = '<option value="all">All generations</option>' +
    Array.from({ length: state.genCount }, (_, i) => {
      const label = ['1st', '2nd', '3rd'][i] || `${i + 1}th`;
      return `<option value="${i}">${label} generation</option>`;
    }).join('');
  if (![...genSel.options].some(o => o.value === curGen)) state.gen = 'all';
  genSel.value = state.gen;

  const surSel = $('#surnameFilter');
  const curSur = state.surname;
  surSel.innerHTML = '<option value="all">All surnames</option>' +
    allSurnames().map(s => `<option value="${esc(s)}">${esc(s)}</option>`).join('');
  if (![...surSel.options].some(o => o.value === curSur)) state.surname = 'all';
  surSel.value = state.surname;
}

function applyFilters() {
  const active = filtersActive();
  const matches = currentMatches();

  $$('#nodes .node').forEach(el => {
    const id = el.dataset.id;
    el.classList.remove('is-dim', 'is-match');
    if (!active) return;
    if (matches.has(id)) el.classList.add('is-match');
    else el.classList.add('is-dim');
  });

  const chip = $('#matchChip');
  if (!active) {
    chip.hidden = true;
  } else {
    chip.hidden = false;
    chip.textContent = matches.size
      ? `${matches.size} ${matches.size === 1 ? 'match' : 'matches'}`
      : 'No matches';
  }

  // Dim timeline + people cards too
  $$('#timeline .tl-item').forEach(el => {
    el.style.display = !active || matches.has(el.dataset.person) ? '' : 'none';
  });
  const dimmed = active && matches.size === 0;
  $$('#people .person-card').forEach(el => {
    el.classList.toggle('is-dim', Boolean(active) && !matches.has(el.dataset.id));
  });
  const peopleEmpty = $('#peopleEmpty');
  if (peopleEmpty) peopleEmpty.hidden = !dimmed;

  $('#clearSearch').hidden = !state.query;
}

/* ─────────────────────────────────────────── profile */

function relChip(p) {
  return `<button class="rel-link" data-goto="${esc(p.id)}">${avatarHTML(p)}${esc(p.name)}</button>`;
}

function profileHTML(p) {
  const gen = state.genOf.get(p.id) ?? 0;
  const parents = (p.parents || []).map(byId).filter(Boolean);
  const spouses = (p.spouses || []).map(byId).filter(Boolean);
  const kids = childrenOf(p.id);

  const facts = [
    ['Born', [fmtDate(p.birth), p.birthPlace].filter(Boolean).join(' — ')],
    ['Died', [fmtDate(p.death), p.deathPlace].filter(Boolean).join(' — ')],
    ['Wedding', fmtDate(p.wedding)],
    ['Known for', p.occupation]
  ].filter(([, v]) => v);

  const events = [
    p.birth && { date: p.birth, label: 'Born', k: 'birth' },
    ...(p.events || []).map(e => ({ date: e.date, label: e.label, k: 'event' })),
    p.wedding && { date: p.wedding, label: `Married${spouses.length ? ' ' + spouses.map(s => s.name).join(' & ') : ''}`, k: 'wedding' },
    p.death && { date: p.death, label: 'Passed away', k: 'death' }
  ].filter(e => e && e.label).sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)));

  const relRow = (label, list) => `
    <div class="rel-row">
      <span class="rel-label">${label}</span>
      ${list.length ? list.map(relChip).join('') : '<span class="rel-none">not recorded</span>'}
    </div>`;

  return `
    <div class="pf-head">
      ${avatarHTML(p)}
      <div class="pf-titles">
        <div class="pf-name">${esc(p.name)}</div>
        <div class="pf-years">${esc(years(p)) || 'Dates not recorded'}</div>
        <div class="pf-badges">
          <span class="badge">Generation ${gen + 1}</span>
          ${p.gender ? `<span class="badge">${esc(p.gender[0].toUpperCase() + p.gender.slice(1))}</span>` : ''}
          ${!p.death && p.birth ? '<span class="badge gold">Living</span>' : ''}
          ${kids.length ? `<span class="badge">${kids.length} ${kids.length === 1 ? 'child' : 'children'}</span>` : ''}
        </div>
      </div>
    </div>

    <div class="pf-actions">
      <button class="btn btn-primary" data-edit="${esc(p.id)}">Edit</button>
      <button class="btn btn-ghost" data-center="${esc(p.id)}">Show in tree</button>
      <button class="btn btn-danger" data-del="${esc(p.id)}">Delete</button>
    </div>

    <div class="pf-body">
      ${facts.length ? `
        <section class="pf-section">
          <div class="facts">
            ${facts.map(([k, v]) => `<div class="fact"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}
          </div>
        </section>` : ''}

      ${p.bio ? `
        <section class="pf-section">
          <h4>Their story</h4>
          <p class="pf-story">${esc(p.bio)}</p>
        </section>` : ''}

      <section class="pf-section">
        <h4>Family</h4>
        <div class="relations">
          ${relRow('Parents', parents)}
          ${relRow('Partner', spouses)}
          ${relRow('Children', kids)}
          ${relRow('Siblings', state.people.filter(o =>
            o.id !== p.id && (o.parents || []).some(x => (p.parents || []).includes(x))))}
        </div>
      </section>

      <section class="pf-section">
        <h4>Milestones</h4>
        ${events.length ? `
          <div class="pf-events">
            ${events.map(e => `
              <div class="pf-event">
                <time>${esc(fmtDate(e.date))}</time>
                <span>${esc(e.label)}</span>
              </div>`).join('')}
          </div>` : '<p class="pf-none">Nothing recorded yet.</p>'}
      </section>
    </div>`;
}

function openProfile(id) {
  const p = byId(id);
  if (!p) return;
  state.selectedId = id;
  $('#profileBody').innerHTML = profileHTML(p);
  $('#profileModal').hidden = false;
  document.body.style.overflow = 'hidden';
  highlightSelection();
}

function highlightSelection() {
  $$('#nodes .node').forEach(el =>
    el.classList.toggle('is-selected', el.dataset.id === state.selectedId));
}

function closeModals() {
  $$('.modal').forEach(m => { m.hidden = true; });
  document.body.style.overflow = '';
}

/* ─────────────────────────────────────────── add / edit form */

function blankPerson() {
  return {
    name: '', gender: '', birth: '', death: '', birthPlace: '', deathPlace: '',
    occupation: '', photo: '', bio: '', wedding: '', parents: [], spouses: [], events: []
  };
}

function pickListHTML(excludeId, selected) {
  return state.people
    .filter(p => p.id !== excludeId)
    .sort((a, b) => a.name.localeCompare(b.name))
    .map(p => `
      <label class="pick">
        <input type="checkbox" value="${esc(p.id)}" ${selected.includes(p.id) ? 'checked' : ''}>
        <span>${esc(p.name)}</span> <small>${esc(years(p))}</small>
      </label>`).join('');
}

function eventRowHTML(date = '', label = '') {
  const row = document.createElement('div');
  row.className = 'event-row';
  row.innerHTML = `
    <input type="text" class="ev-date" placeholder="2010-07-15" value="${esc(date)}" maxlength="40">
    <input type="text" class="ev-label" placeholder="What happened" value="${esc(label)}" maxlength="300">
    <button type="button" class="icon-btn ev-remove" aria-label="Remove milestone">✕</button>`;
  return row;
}

function openForm(id = null) {
  closeModals();
  const editing = id ? byId(id) : null;
  const p = editing ? { ...blankPerson(), ...editing } : blankPerson();

  $('#formTitle').textContent = editing ? `Edit ${editing.name}` : 'Add person';
  const form = $('#personForm');
  form.reset();
  $$('.err', form).forEach(e => { e.textContent = ''; });
  $$('input.invalid', form).forEach(e => e.classList.remove('invalid'));

  ['name', 'gender', 'birth', 'death', 'birthPlace', 'deathPlace', 'occupation', 'photo', 'bio', 'wedding']
    .forEach(k => { if (form.elements[k]) form.elements[k].value = p[k] || ''; });

  $('#pickParents').innerHTML = pickListHTML(id, p.parents || []);
  $('#pickSpouses').innerHTML = pickListHTML(id, p.spouses || []);

  const rows = $('#eventRows');
  rows.innerHTML = '';
  (p.events || []).forEach(e => rows.appendChild(eventRowHTML(e.date, e.label)));
  if (!rows.children.length) {
    const empty = document.createElement('p');
    empty.className = 'event-empty';
    empty.textContent = 'No milestones yet.';
    rows.appendChild(empty);
  }

  const del = $('#btnDelete');
  del.hidden = !editing;
  del.dataset.id = id || '';

  $('#formModal').hidden = false;
  document.body.style.overflow = 'hidden';
  setTimeout(() => form.elements.name.focus(), 60);
}

function readForm() {
  const form = $('#personForm');
  const val = k => (form.elements[k] ? form.elements[k].value.trim() : '');

  const person = blankPerson();
  ['name', 'gender', 'birth', 'death', 'birthPlace', 'deathPlace', 'occupation', 'photo', 'bio', 'wedding']
    .forEach(k => { person[k] = val(k); });

  person.parents = $$('#pickParents input:checked').map(i => i.value);
  person.spouses = $$('#pickSpouses input:checked').map(i => i.value);

  person.events = $$('#eventRows .event-row')
    .map(r => ({ date: r.querySelector('.ev-date').value.trim(), label: r.querySelector('.ev-label').value.trim() }))
    .filter(e => e.date || e.label);

  return person;
}

async function submitForm(event) {
  event.preventDefault();
  const form = $('#personForm');
  const person = readForm();

  $$('.err', form).forEach(e => { e.textContent = ''; });
  $$('input.invalid', form).forEach(e => e.classList.remove('invalid'));

  if (!person.name) {
    form.elements.name.classList.add('invalid');
    $('[data-for="name"]', form).textContent = 'Please enter a name.';
    form.elements.name.focus();
    return;
  }

  const id = $('#btnDelete').dataset.id || null;
  const btn = form.querySelector('button[type="submit"]');
  btn.disabled = true;
  try {
    await savePerson(person, id);
    closeModals();
    renderAll();
    toast(id ? 'Changes saved.' : `${person.name} added to the tree.`);
    if (!id) setTimeout(() => openProfile(state.people[state.people.length - 1].id), 250);
  } catch (err) {
    toast(err.message || 'Could not save.');
  } finally {
    btn.disabled = false;
  }
}

async function confirmDelete(id) {
  const p = byId(id);
  if (!p) return;
  const kids = childrenOf(id);
  const msg = kids.length
    ? `Delete ${p.name}? Their ${kids.length === 1 ? 'child' : 'children'} will stay in the tree, but the link to this person will be removed.`
    : `Delete ${p.name} from the family tree?`;
  if (!confirm(msg)) return;
  try {
    await deletePerson(id);
    closeModals();
    renderAll();
    toast(`${p.name} removed.`);
  } catch (err) {
    toast(err.message || 'Could not delete.');
  }
}

/* ─────────────────────────────────────────── timeline */

function buildEvents() {
  const out = [];
  state.people.forEach(p => {
    if (p.birth) out.push({ date: p.birth, kind: 'birth', label: `${p.name} was born`, where: p.birthPlace, p });
    (p.events || []).forEach(e => {
      if (e.date || e.label) out.push({ date: e.date, kind: 'event', label: e.label || 'Milestone', where: '', p });
    });
    if (p.wedding) {
      const names = (p.spouses || []).map(byId).filter(Boolean).map(s => s.name);
      out.push({
        date: p.wedding, kind: 'wedding',
        label: names.length ? `${p.name} married ${names.join(' & ')}` : `${p.name} married`,
        where: '', p
      });
    }
    if (p.death) out.push({ date: p.death, kind: 'death', label: `${p.name} passed away`, where: p.deathPlace, p });
  });
  return out.sort((a, b) =>
    dateKey(a.date).localeCompare(dateKey(b.date)) || a.p.name.localeCompare(b.p.name));
}

function renderTimeline() {
  const events = buildEvents();
  const el = $('#timeline');

  if (!events.length) {
    el.innerHTML = `<div class="page-head"><h2>Timeline</h2></div>
      <p class="pc-empty">No dates recorded yet — add birthdays and milestones to build the family's chronology.</p>`;
    return;
  }

  const people = new Set(events.map(e => e.p.id));
  let html = `
    <div class="page-head">
      <h2>Timeline</h2>
      <p>Every recorded date in the family, oldest first — ${events.length} moment${events.length === 1 ? '' : 's'}
      across ${people.size} ${people.size === 1 ? 'person' : 'people'}.</p>
    </div>
    <div class="timeline">`;

  let year = null;
  events.forEach(e => {
    const y = (String(e.date).match(/^\d{4}/) || ['Date unknown'])[0];
    if (y !== year) {
      year = y;
      const count = events.filter(x => (String(x.date).match(/^\d{4}/) || [''])[0] === y).length;
      html += `<div class="tl-year">${esc(y)} <small>${count} ${count === 1 ? 'event' : 'events'}</small></div>`;
    }
    html += `
      <div class="tl-item k-${e.kind}" data-person="${esc(e.p.id)}">
        <div class="tl-rail"><span class="tl-dot"></span></div>
        <div class="tl-body">
          <div class="tl-date">${esc(fmtDate(e.date) || 'Date unknown')}${e.where ? ' · ' + esc(e.where) : ''}</div>
          <div class="tl-label">${esc(e.label)}</div>
          <button class="tl-person" data-goto="${esc(e.p.id)}">${avatarHTML(e.p)}${esc(e.p.name)}</button>
        </div>
      </div>`;
  });

  el.innerHTML = html + '</div>';
}

/* ─────────────────────────────────────────── people view */

function renderPeople() {
  const sorted = [...state.people].sort((a, b) =>
    (state.genOf.get(a.id) ?? 0) - (state.genOf.get(b.id) ?? 0) ||
    dateKey(a.birth).localeCompare(dateKey(b.birth)) ||
    a.name.localeCompare(b.name));

  const el = $('#people');
  if (!sorted.length) {
    el.innerHTML = '<p class="pc-empty">Nobody here yet.</p>';
    return;
  }

  el.innerHTML = `
    <div class="page-head">
      <h2>Everyone</h2>
      <p>${sorted.length} ${sorted.length === 1 ? 'person' : 'people'} across
      ${state.genCount} ${state.genCount === 1 ? 'generation' : 'generations'}. Click anyone to open their profile.</p>
    </div>
    <div class="people-grid">
      ${sorted.map(p => {
        const gen = state.genOf.get(p.id) ?? 0;
        const meta = [p.occupation, p.birthPlace].filter(Boolean).join(' · ');
        return `
          <button class="person-card" data-id="${esc(p.id)}">
            ${avatarHTML(p)}
            <div class="pc-body">
              <div class="pc-name">${esc(p.name)}</div>
              <div class="pc-years">${esc(years(p))}</div>
              ${meta ? `<div class="pc-meta">${esc(meta)}</div>` : ''}
              <span class="pc-gen">Gen ${gen + 1}</span>
            </div>
          </button>`;
      }).join('')}
      <p class="pc-empty" id="peopleEmpty" hidden>Nobody matches your filters.</p>
    </div>`;
}

/* ─────────────────────────────────────────── header + orchestration */

function renderHeader() {
  $('#treeTitle').textContent = state.meta.title || 'Family Tree';
  document.title = (state.meta.title || 'Family Tree');
  const n = state.people.length;
  $('#statLine').textContent = n
    ? `${n} ${n === 1 ? 'person' : 'people'} · ${state.genCount} ${state.genCount === 1 ? 'generation' : 'generations'}`
    : 'No one here yet';
}

function renderAll() {
  computeGens();
  renderHeader();
  refreshFilterOptions();

  const empty = state.people.length === 0;

  if (empty) {
    $('#view-empty').hidden = false;
    ['tree', 'timeline', 'people'].forEach(v => { $(`#view-${v}`).hidden = true; });
    $('#zoomGroup').style.visibility = 'hidden';
    applyFilters();
    return;
  }

  $('#view-empty').hidden = true;
  renderTree();
  renderTimeline();
  renderPeople();
  setView(state.view);
  applyFilters();
  highlightSelection();
}

let treeScrollPos = null;

function setView(view) {
  const prev = state.view;
  const scroll = $('#treeScroll');

  if (prev === 'tree' && view !== 'tree') {
    treeScrollPos = { l: scroll.scrollLeft, t: scroll.scrollTop };
  }
  state.view = view;

  ['tree', 'timeline', 'people'].forEach(v => { $(`#view-${v}`).hidden = v !== view; });

  $$('.tab').forEach(t => {
    const on = t.dataset.view === view;
    t.classList.toggle('is-active', on);
    t.setAttribute('aria-selected', String(on));
  });

  $('#zoomGroup').style.visibility = view === 'tree' ? '' : 'hidden';

  if (view === 'tree' && prev !== 'tree' && treeScrollPos) {
    scroll.scrollLeft = treeScrollPos.l;
    scroll.scrollTop = treeScrollPos.t;
  }
}

/* ─────────────────────────────────────────── share / info */

function openInfo(html) {
  $('#infoBody').innerHTML = html;
  $('#infoModal').hidden = false;
  document.body.style.overflow = 'hidden';
}

function openShare() {
  const url = location.href;
  const live = state.api;
  openInfo(`
    <div class="info-inner">
      <h3>Invite the family</h3>
      <p>Send family members this link — it works on a phone, tablet or computer, no install needed.</p>
      <div class="link-box">${esc(url)}
        <button class="btn btn-mini" id="copyLink" style="margin-left:auto;flex:0 0 auto">Copy</button>
      </div>
      ${live ? `
        <p><strong>Live editing is on.</strong> Anyone who opens this link sees the same tree, and any
        change someone makes is saved for everybody straight away.</p>
        <div class="info-note">Keep this server running to keep editing. Export a JSON backup from the
        ⋯ menu every so often — it's the whole family in one file.</div>`
      : `
        <p><strong>Read-only sharing.</strong> This copy is running from static hosting, so everyone sees
        the same published tree. Edits made in a browser are saved only in that browser.</p>
        <div class="info-note">For the whole family to edit together, run the included Node.js server
        (see README.md) and share the link it prints.</div>`}
    </div>`);
}

/* ─────────────────────────────────────────── menu actions */

function handleMenu(action) {
  $('#menu').hidden = true;
  $('#btnMenu').setAttribute('aria-expanded', 'false');

  switch (action) {
    case 'rename': {
      const next = prompt('Family tree name:', state.meta.title || '');
      if (next && next.trim()) {
        state.meta.title = next.trim().slice(0, 160);
        saveMeta()
          .then(() => renderHeader())
          .catch(err => toast(err.message || 'Could not rename.'));
      }
      break;
    }
    case 'export': {
      const blob = new Blob(
        [JSON.stringify({ meta: state.meta, people: state.people }, null, 2)],
        { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'family-tree.json';
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      toast('Backup downloaded.');
      break;
    }
    case 'import':
      $('#importFile').click();
      break;
    case 'expand':
      state.collapsed.clear();
      renderTree();
      toast('All branches expanded.');
      break;
    case 'collapse': {
      state.collapsed.clear();
      state.people.forEach(p => {
        if ((state.genOf.get(p.id) ?? 0) < state.genCount - 2 && childrenOf(p.id).length) {
          state.collapsed.add(p.id);
        }
      });
      renderTree();
      toast('Tree folded to the last two generations.');
      break;
    }
    case 'reset':
      if (confirm('Discard the changes saved in this browser and go back to the published tree?')) {
        store.del(LOCAL_KEY);
        location.reload();
      }
      break;
  }
}

async function doImport(file) {
  let data;
  try {
    data = JSON.parse(await file.text());
  } catch {
    toast('That file is not valid JSON.');
    return;
  }
  if (!Array.isArray(data.people)) {
    toast('That file does not contain a family tree.');
    return;
  }
  if (!confirm(`Replace the current tree with ${data.people.length} people from “${file.name}”?`)) return;
  try {
    await replaceFamily(data);
    renderAll();
    fitTree();
    toast('Family tree imported.');
  } catch (err) {
    toast(err.message || 'Import failed.');
  }
}

/* ─────────────────────────────────────────── wiring */

function wire() {
  /* tabs */
  $$('.tab').forEach(t => t.addEventListener('click', () => setView(t.dataset.view)));

  /* search + filters */
  const search = $('#search');
  search.addEventListener('input', () => { state.query = search.value; applyFilters(); });
  search.addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      const matches = currentMatches();
      const ids = [...(matches || new Set())].filter(id => state.pos.has(id));
      ids.sort((a, b) =>
        state.pos.get(a).y - state.pos.get(b).y ||
        state.pos.get(a).x - state.pos.get(b).x);
      if (ids.length) centerOn(ids[0]);
    }
    if (e.key === 'Escape') { search.value = ''; state.query = ''; applyFilters(); }
  });
  $('#clearSearch').addEventListener('click', () => {
    search.value = ''; state.query = ''; applyFilters(); search.focus();
  });
  $('#genFilter').addEventListener('change', e => { state.gen = e.target.value; applyFilters(); });
  $('#surnameFilter').addEventListener('change', e => { state.surname = e.target.value; applyFilters(); });

  /* zoom */
  $('#zoomIn').addEventListener('click', () => setZoom(state.scale + 0.15));
  $('#zoomOut').addEventListener('click', () => setZoom(state.scale - 0.15));
  $('#zoomFit').addEventListener('click', fitTree);

  /* tree interaction */
  $('#nodes').addEventListener('click', e => {
    const kid = e.target.closest('[data-kids]');
    if (kid) {
      e.stopPropagation();
      const id = kid.dataset.kids;
      state.collapsed.has(id) ? state.collapsed.delete(id) : state.collapsed.add(id);
      renderTree();
      return;
    }
    const node = e.target.closest('.node');
    if (node) openProfile(node.dataset.id);
  });

  $('#nodes').addEventListener('dblclick', e => {
    if (e.target.closest('[data-kids]')) return;
    const node = e.target.closest('.node');
    if (node) openForm(node.dataset.id);
  });

  $('#nodes').addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const node = e.target.closest('.node');
    if (node) { e.preventDefault(); openProfile(node.dataset.id); }
  });

  /* drag to pan */
  const scroll = $('#treeScroll');
  let pan = null;
  scroll.addEventListener('mousedown', e => {
    if (e.button !== 0 || e.target.closest('.node, button')) return;
    pan = { x: e.clientX, y: e.clientY, l: scroll.scrollLeft, t: scroll.scrollTop };
    scroll.classList.add('is-panning');
  });
  window.addEventListener('mousemove', e => {
    if (!pan) return;
    scroll.scrollLeft = pan.l - (e.clientX - pan.x);
    scroll.scrollTop = pan.t - (e.clientY - pan.y);
  });
  window.addEventListener('mouseup', () => {
    pan = null;
    scroll.classList.remove('is-panning');
  });

  /* buttons */
  $('#btnAdd').addEventListener('click', () => openForm());
  $('#emptyAdd').addEventListener('click', () => openForm());
  $('#btnShare').addEventListener('click', openShare);
  $('#btnMenu').addEventListener('click', e => {
    e.stopPropagation();
    const menu = $('#menu');
    menu.hidden = !menu.hidden;
    $('#btnMenu').setAttribute('aria-expanded', String(!menu.hidden));
  });
  document.addEventListener('click', e => {
    if (!e.target.closest('.menu-wrap')) {
      $('#menu').hidden = true;
      $('#btnMenu').setAttribute('aria-expanded', 'false');
    }
  });
  $('#menu').addEventListener('click', e => {
    const item = e.target.closest('[data-act]');
    if (item) handleMenu(item.dataset.act);
  });

  $('#emptySample').addEventListener('click', async () => {
    const raw = store.get(PRISTINE_KEY);
    let data = null;
    if (raw) { try { data = JSON.parse(raw); } catch { data = null; } }
    if (!data) {
      try {
        const res = await fetch('family.json', { cache: 'no-store' });
        if (res.ok) data = await res.json();
      } catch { /* nothing to restore */ }
    }
    if (!data || !Array.isArray(data.people) || !data.people.length) {
      toast('No backup found to restore.');
      return;
    }
    if (!confirm(`Restore the sample family (${data.people.length} people)? This replaces the current tree.`)) return;
    await replaceFamily(data);
    renderAll();
    fitTree();
    toast('Sample family restored.');
  });

  /* modal closing */
  document.addEventListener('click', e => {
    if (e.target.closest('[data-close]')) closeModals();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') closeModals();
  });

  /* profile actions (delegated — content is re-rendered) */
  $('#profileBody').addEventListener('click', e => {
    const goto = e.target.closest('[data-goto]');
    if (goto) { closeModals(); reveal(goto.dataset.goto); return; }

    const edit = e.target.closest('[data-edit]');
    if (edit) { closeModals(); openForm(edit.dataset.edit); return; }

    const center = e.target.closest('[data-center]');
    if (center) {
      const id = center.dataset.center;
      closeModals();
      setView('tree');
      expandTo(id);
      renderTree();
      setTimeout(() => centerOn(id), 60);
      return;
    }

    const del = e.target.closest('[data-del]');
    if (del) confirmDelete(del.dataset.del);
  });

  /* timeline + people navigation */
  $('#timeline').addEventListener('click', e => {
    const b = e.target.closest('[data-goto]');
    if (b) reveal(b.dataset.goto);
  });
  $('#people').addEventListener('click', e => {
    const card = e.target.closest('.person-card');
    if (card) openProfile(card.dataset.id);
  });

  /* form */
  $('#personForm').addEventListener('submit', submitForm);
  $('#addEvent').addEventListener('click', () => {
    const rows = $('#eventRows');
    const empty = rows.querySelector('.event-empty');
    if (empty) empty.remove();
    rows.appendChild(eventRowHTML());
  });
  $('#eventRows').addEventListener('click', e => {
    const rm = e.target.closest('.ev-remove');
    if (!rm) return;
    rm.closest('.event-row').remove();
    if (!$('#eventRows').children.length) {
      const p = document.createElement('p');
      p.className = 'event-empty';
      p.textContent = 'No milestones yet.';
      $('#eventRows').appendChild(p);
    }
  });
  $('#btnDelete').addEventListener('click', () => confirmDelete($('#btnDelete').dataset.id));

  /* import */
  $('#importFile').addEventListener('change', e => {
    const file = e.target.files && e.target.files[0];
    if (file) doImport(file);
    e.target.value = '';
  });

  /* banner */
  $('#bannerClose').addEventListener('click', () => { $('#modeBanner').hidden = true; });
  $('#bannerAction').addEventListener('click', openShare);

  window.addEventListener('resize', () => applyZoom());
}

/** Open someone's profile from anywhere, revealing them if folded away. */
function reveal(id) {
  setView('tree');
  expandTo(id);
  renderTree();
  setTimeout(() => {
    centerOn(id);
    const el = $(`#nodes .node[data-id="${CSS.escape(id)}"]`);
    if (el) {
      el.classList.add('is-match');
      setTimeout(() => el.classList.remove('is-match'), 1800);
    }
  }, 60);
}

/* ─────────────────────────────────────────── boot */

async function boot() {
  wire();
  await loadFamily();
  renderAll();

  if (!state.api) {
    $('#modeBannerText').textContent = state.localEdits
      ? 'You are viewing your own saved copy of this tree. Changes stay in this browser.'
      : 'This copy is running without a server — anyone can browse it, but edits are saved only in your browser.';
    $('#modeBanner').hidden = false;
    $('#bannerAction').hidden = false;
    $('#bannerAction').textContent = 'How to share';
    $('#menuReset').hidden = !state.localEdits;
  }

  if (state.people.length) {
    fitTree();
    // Fitting can shrink a big tree until names are unreadable — start at a
    // comfortable size instead and let people pan/fit from there.
    if (state.scale < 0.75) setZoom(1);
    const hint = $('#treeHint');
    hint.classList.add('show');
    setTimeout(() => hint.classList.remove('show'), 5000);
  }
}

boot().catch(err => {
  console.error(err);
  toast('Could not start the app: ' + err.message);
});
