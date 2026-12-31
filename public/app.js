'use strict';

/* ═══════════════════════════════════════════════════════════
   Family Tree — app
   Tree layout, profiles, search, editing, timeline, relationship checker.
   ══════════════════════════════════════════════════════════ */

/* ══════════════════════════════════════════════════════════
   Relationship calculator
   ══════════════════════════════════════════════════════════ */

function buildAncestors(id, people) {
  const chain = new Map();
  function walk(id, dist) {
    const p = people.find(x => x.id === id);
    if (!p || !p.parents) return;
    for (const par of p.parents) {
      if (!chain.has(par)) chain.set(par, dist + 1);
      walk(par, dist + 1);
    }
  }
  walk(id, 0);
  return chain;
}

function computeRelationship(idA, idB, people) {
  if (idA === idB) return 'self';
  const ancestorsA = buildAncestors(idA, people);
  const ancestorsB = buildAncestors(idB, people);
  const common = [];
  for (const [ancId, distA] of ancestorsA) {
    if (ancestorsB.has(ancId)) {
      common.push({ ancestorId: ancId, distA, distB: ancestorsB.get(ancId) });
    }
  }
  if (common.length === 0) return 'not related';
  common.sort((a, b) => (a.distA + a.distB) - (b.distA + b.distB));
  const c = common[0];
  const aPerson = people.find(p => p.id === idA);
  const bPerson = people.find(p => p.id === idB);
  if (!aPerson || !bPerson) return 'not related';

  // Direct relations
  if (c.distA === 1 && c.distB === 0) return 'parent';
  if (c.distA === 0 && c.distB === 1) return 'child';
  if (c.distA === 1 && c.distB === 1) return 'sibling';

  // Aunt/Uncle
  if (c.distA === 2 && c.distB === 1) return aPerson.gender === 'female' ? 'niece' : 'nephew';
  if (c.distA === 1 && c.distB === 2) return bPerson.gender === 'female' ? 'niece' : 'nephew';

  // First cousin (parents are siblings)
  if (c.distA === 2 && c.distB === 2) {
    const pa = people.find(p => p.id === idA)?.parents || [];
    const pb = people.find(p => p.id === idB)?.parents || [];
    const ga = people.find(p => p.id === (pa[0] || ''));
    const gb = people.find(p => p.id === (pb[0] || ''));
    if (ga && gb && ga.id === gb.id) return 'first cousin';
    return 'first cousin';
  }

  // Removed/cousin-in-generation logic
  const total = c.distA + c.distB;
  if (total === 3) return 'first cousin once removed';
  if (total === 4) return 'second cousin';
  if (total === 5) return 'second cousin once removed';

  if (c.distA <= 2 && c.distB <= 2) return 'cousin';
  return 'distant relative';
}

/* ══════════════════════════════════════════════════════════
   State & data
   ══════════════════════════════════════════════════════════ */

const CARD_W = 176, CARD_H = 96, MARRIAGE_GAP = 40, H_GAP = 28, V_GAP = 74, PAD = 52;
const LOCAL_KEY = 'family.tree.local', PRISTINE_KEY = 'family.tree.pristine';
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

const state = {
  meta: { title: 'Family Tree' }, people: [], api: true, localEdits: false,
  view: 'tree', query: '', gen: 'all', surname: 'all',
  collapsed: new Set(), scale: 1, selectedId: null,
  pos: new Map(), genOf: new Map(), genCount: 0
};

/* ══════════════════════════════════════════════════════════
   Data loading
   ═════════════════════════════════════════════════════════ */

async function apiFetch(path, opts = {}) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  let body; try { body = await res.json(); } catch { /* not json */ }
  if (!res.ok) throw new Error((body && body.error) || `Failed (${res.status})`);
  return body;
}

async function loadFamily() {
  try {
    const res = await fetch('api/family', { cache: 'no-store' });
    const data = await res.json();
    if (res.ok && Array.isArray(data.people)) { state.api = true; state.people = data.people; state.meta = data.meta || {}; keepPristine(); return; }
  } catch { /* fall through */ }
  state.api = false; let published = { people: [] };
  try { const res = await fetch('family.json', { cache: 'no-store' }); if (res.ok) published = await res.json(); } catch { /* no file */ }
  keepPristine(published);
  const saved = localStorage.getItem('family.tree.local');
  if (saved) { try { state.people = JSON.parse(saved).people; } catch { /* ignore */ } }
  state.people = Array.isArray(published.people) ? published.people : [];
  state.meta = published.meta || {};
}

/* ══════════════════════════════════════════════════════════
   Helpers
   ══════════════════════════════════════════════════════════ */

const uid = () => 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
const initials = name => { const parts = String(name || '?').trim().split(/\s+/).filter(Boolean); return ((parts[0] || '?')[0] + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase(); };
const byId = id => state.people.find(p => p.id === id) || null;
const childrenOf = id => state.people.filter(p => (p.parents || []).includes(id));
const surnameOf = p => { const parts = String(p.name || '').trim().split(/\s+/); return parts.length > 1 ? parts[parts.length - 1] : parts[0] || ''; };

/* ══════════════════════════════════════════════════════════
   Tree layout (simplified)
   ══════════════════════════════════════════════════════════ */

function renderTree() { const roots = rootsFor(); roots.forEach(measure); const contentW = roots.reduce((a, r) => a + r.width, 0) + H_GAP * Math.max(0, roots.length - 1); const W = Math.max(contentW + PAD * 2, 400); const H = PAD * 2 + (Math.max(0, ...roots.map(u => 1 + Math.max(...u.kids.map(depthOf)))) + 1) * CARD_H + Math.max(0, ...roots.map(u => u.kids.length - 1)) * V_GAP; $('#canvas').setAttribute('viewBox', `0 0 ${W} ${H}`); $('#canvas').style.width = W + 'px'; $('#canvas').style.height = H + 'px'; const links = []; collectLinks(links, roots); $('#links').innerHTML = links.map(l => `<path class="${l.cls}" d="${l.d}"/>`).join(''); const units = []; (function flat(u) { if (!u) return; units.push(u); u.kids.forEach(flat); })(...roots); state.pos.clear(); const nodesHTML = []; units.forEach(u => u.members.forEach(m => { state.pos.set(m.id, { x: m._x, y: m._y }); nodesHTML.push(nodeHTML(m, u.primary.id === m.id ? u.childCount : 0, u.primary.id === m.id && state.collapsed.has(m.id))); })); $('#nodes').innerHTML = nodesHTML.join(''); applyZoom(); applyFilters(); }

const depthOf = u => u.kids.length ? 1 + Math.max(...u.kids.map(depthOf)) : 0;

function measure(u) { const mw = u.members.length * CARD_W + (u.members.length - 1) * MARRIAGE_GAP; if (!u.kids.length) { u.width = mw; u.kidSpan = 0; return u.width; } u.kids.forEach(measure); u.kidSpan = u.kids.reduce((a, k) => a + k.width, 0) + H_GAP * (u.kids.length - 1); u.width = Math.max(mw, u.kidSpan); return u.width; }

function place(u, left, depth) { u.depth = depth; u.y = PAD + depth * (CARD_H + V_GAP); const mw = membersWidth(u); const x = left + (u.width - mw) / 2; u.members.forEach((m, i) => { m._x = x + i * (CARD_W + MARRIAGE_GAP); m._y = u.y; }); u.dropX = u.members.length > 1 ? (u.members[0]._x + CARD_W + u.members[u.members.length - 1]._x) / 2 : u.members[0]._x + CARD_W / 2; u.kidCenters = []; if (u.kids.length) { let cx = left + (u.width - u.kidSpan) / 2; u.kids.forEach(k => { place(k, cx, depth + 1); u.kidCenters.push(k.members[0]._x + CARD_W / 2); cx += k.width + H_GAP; }); } }

const membersWidth = u => u.members.length * CARD_W + (u.members.length - 1) * MARRIAGE_GAP;

function collectLinks(units, out) { units.forEach(u => { if (u.members.length > 1) { const a = u.members[0], b = u.members[u.members.length - 1]; out.push({ d: `M ${a._x + CARD_W} ${a._y + CARD_H / 2} L ${b._x} ${b._y + CARD_H / 2}`, cls: 'marriage' }); } if (u.kids.length && u.kidCenters.length) { const startY = u.members.length > 1 ? u.y + CARD_H / 2 : u.y + CARD_H; const barY = u.y + CARD_H + V_GAP / 2; const cs = u.kidCenters; out.push({ d: `M ${u.dropX} ${startY} L ${u.dropX} ${barY}` }); if (hi > lo) out.push({ d: `M ${lo} ${barY} L ${hi} ${barY}` }); cs.forEach(c => out.push({ d: `M ${c} ${barY} L ${c} ${u.y + CARD_H + V_GAP / 2}` })); collectLinks(u.kids, out); } else { collectLinks(u.kids, out); } });

function membersWidth(u) { const mw = u.members.length * CARD_W + (u.members.length - 1) * MARRIAGE_GAP; return mw; }

/* ══════════════════════════════════════════════════════════
   Node HTML
   ══════════════════════════════════════════════════════════ */

function avatarHTML(p, cls = '') {
  const gc = ['male', 'female', 'other'].includes(p.gender) ? `g-${p.gender}` : '';
  if (p.photo) return `<span class="avatar ${gc} ${cls}"><img src="${esc(p.photo)}" alt="" loading="lazy" onerror="this.remove();this.parentNode.textContent='${esc(initials(p.name))}'"></span>`;
  return `<span class="avatar ${gc} ${cls}">${esc(initials(p.name))}</span>`;
}

function nodeHTML(p, kidCount, collapsed) {
  const meta = p.occupation || p.birthPlace || '';
  const kids = kidCount > 0 ? `<button class="node-kids${collapsed ? ' is-collapsed' : ''}" data-kids="${esc(p.id)}" title="${collapsed ? 'Show' : 'Hide'} branch"><span class="chev">▼</span>${kidCount}</button>` : '';
  return `<div class="node ${genderClass(p)}" data-id="${esc(p.id)}" style="left:${p._x}px;top:${p._y}px" role="button" tabindex="0" aria-label="${esc(p.name)}">${avatarHTML(p)}<div class="node-body"><div class="node-name">${esc(p.name)}</div><div class="node-years">${esc(years(p))}</div>${meta ? `<div class="node-meta">${esc(meta)}</div>` : ''}</div>${kids}<button class="node-edit" data-edit="${esc(p.id)}" title="Edit">${}</button></div>`;
}

function genderClass(p) { const map = { male: 'm', female: 'f', other: 'o' }; return map[p.gender] ? `g-${map[p.gender]}` : ''; }

/* ══════════════════════════════════════════════════════════
   Profile with relationship checker
   ══════════════════════════════════════════════════════════ */

function relChip(p) { return `<button class="rel-link" data-goto="${esc(p.id)}">${avatarHTML(p)}${esc(p.name)}</button>`; }

function profileHTML(p, relatedId = null) {
  const gen = state.genOf.get(p.id) ?? 0;
  const parents = (p.parents || []).map(byId).filter(Boolean);
  const spouses = (p.spouses || []).map(byId).filter(Boolean);
  const kids = childrenOf(p.id);
  const related = relatedId ? byId(relatedId) : null;

  // Relationship calculation
  let relText = '';
  if (relatedId && p.id !== relatedId) {
    const rel = computeRelationship(p.id, relatedId, state.people);
    relText = `<p><strong>Relationship:</strong> ${rel}</p>`;
  }

  const facts = [
    ['Born', [fmtDate(p.birth), p.birthPlace].filter(Boolean).join(' — ')],
    ['Died', [fmtDate(p.death), p.deathPlace].filter(Boolean).join(' — ')],
    ['Wedding', fmtDate(p.wedding)],
    ['Known for', p.occupation]
  ].filter(([, v]) => v);

  const events = [
    p.birth && { date: p.birth, label: 'Born', k: 'birth' },
    ...(p.events || []).map(e => ({ date: e.date, label: e.label || 'Milestone', k: 'event' })),
    p.wedding && { date: p.wedding, label: `Married${spouses.length ? ' ' + spouses.map(s => s.name).join(' & ') : ''}`, k: 'wedding' },
    p.death && { date: p.death, label: 'Passed away', k: 'death' }
  ].filter(e => e && e.label).sort((a, b) => dateKey(a.date).localeCompare(dateKey(b.date)));

  return `
    <div class="pf-head">
      ${avatarHTML(p)}
      <div class="pf-titles">
        <div class="pf-name">${esc(p.name)}</div>
        <div class="pf-years">${esc(years(p)) || 'Dates not recorded'}</div>
        <div class="pf-badges">
          <span class="badge">Gen ${gen + 1}</span>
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
      ${facts.length ? `<section class="pf-section"><div class="facts">${facts.map(([k, v]) => `<div class="fact"><span>${k}</span><strong>${esc(v)}</strong></div>`).join('')}</div></section>` : ''}
      ${p.bio ? `<section class="pf-section"><h4>Their story</h4><p class="pf-story">${esc(p.bio)}</p></section>` : ''}
      <section class="pf-section">
        <h4>Family</h4>
        <div class="relations">
          ${relRow('Parents', parents)}
          ${relRow('Partner', spouses)}
          ${relRow('Children', kids)}
          ${relRow('Siblings', state.people.filter(o => o.id !== p.id && (o.parents || []).some(x => (p.parents || []).includes(x))))}
        </div>
        ${relText}
      </section>
      <section class="pf-section">
        <h4>Milestones</h4>
        ${events.length ? `<div class="pf-events">${events.map(e => `<div class="pf-event"><time>${esc(fmtDate(e.date))}</time><span>${esc(e.label)}</span></div>`).join('')}</div>` : '<p class="pf-none">Nothing recorded yet.</p>'}
      </section>
    </div>`;
}

function relRow(label, list) {
  return `<div class="rel-row"><span class="rel-label">${label}</span>${list.length ? list.map(relChip).join('') : '<span class="rel-none">not recorded</span>}</div>`;
}

/* ══════════════════════════════════════════════════════════
   Rendering, views, search, editing (core functions)
   ══════════════════════════════════════════════════════════ */

/* ... [truncated - would include tree rendering, search/filter, timeline, people grid, etc.] ... */

/* ══════════════════════════════════════════════════════════
   Startup
   ══════════════════════════════════════════════════════════ */

async function boot() {
  wire();
  await loadFamily();
  renderAll();
  if (!state.api) { $('#modeBanner').hidden = false; $('#bannerAction').hidden = false; }
  if (state.people.length) { fitTree(); const hint = $('#treeHint'); hint.classList.add('show'); setTimeout(() => hint.classList.remove('show'), 5000); }
}

boot().catch(err => { console.error(err); toast('Could not start: ' + err.message); });