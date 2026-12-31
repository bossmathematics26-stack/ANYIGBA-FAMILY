'use strict';

/**
 * Family Tree server
 * ------------------
 * Serves the static site from /public and exposes a small JSON API that
 * reads and writes /public/family.json (the single source of truth, so the
 * same folder also works when uploaded to a plain static host).
 *
 *   GET    /api/family       -> { meta, people[] }
 *   POST   /api/people       -> create one person
 *   PUT    /api/people/:id   -> update one person
 *   DELETE /api/people/:id   -> delete one person + clean up references
 *   PUT    /api/family       -> replace the whole tree (import)
 */

const fs = require('fs');
const path = require('path');
const express = require('express');

const app = express();
const PORT = process.env.PORT || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const DATA_FILE = path.join(PUBLIC_DIR, 'family.json');

const FIELDS = [
  'name', 'gender', 'birth', 'death', 'birthPlace', 'deathPlace',
  'occupation', 'photo', 'bio', 'wedding', 'parents', 'spouses', 'events'
];

app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));
app.use(express.static(PUBLIC_DIR, { extensions: ['html'] }));

/* ------------------------------------------------------------------ data */

function readData() {
  try {
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    if (!parsed || typeof parsed !== 'object') throw new Error('bad file');
    if (!Array.isArray(parsed.people)) parsed.people = [];
    return {
      meta: parsed.meta && typeof parsed.meta === 'object' ? parsed.meta : {},
      people: parsed.people
    };
  } catch (err) {
    return { meta: {}, people: [] };
  }
}

function writeData(data) {
  const tmp = DATA_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmp, DATA_FILE); // atomic-ish: readers never see a half file
}

/** Whitelist + normalise whatever the client sent. */
function cleanPerson(raw) {
  const p = {};
  FIELDS.forEach(k => { if (raw && raw[k] !== undefined) p[k] = raw[k]; });

  p.name = String(p.name || '').trim().slice(0, 120);
  ['gender', 'birth', 'death', 'birthPlace', 'deathPlace', 'occupation', 'photo', 'wedding']
    .forEach(k => { p[k] = String(p[k] || '').trim().slice(0, 400); });
  p.bio = String(p.bio || '').slice(0, 5000);

  const idList = v => Array.isArray(v)
    ? [...new Set(v.filter(x => typeof x === 'string' && x).slice(0, 100))]
    : [];

  p.parents = idList(p.parents);
  p.spouses = idList(p.spouses);
  p.events = Array.isArray(p.events)
    ? p.events.slice(0, 200).map(e => ({
        date: String((e && e.date) || '').trim().slice(0, 40),
        label: String((e && e.label) || '').trim().slice(0, 300)
      })).filter(e => e.date || e.label)
    : [];

  return p;
}

function newId() {
  return 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

/** Remove every trace of a person from the rest of the family. */
function detach(data, id) {
  data.people.forEach(p => {
    p.parents = (p.parents || []).filter(x => x !== id);
    p.spouses = (p.spouses || []).filter(x => x !== id);
  });
}

function findPerson(data, id) {
  return data.people.find(p => p.id === id);
}

/* ------------------------------------------------------------------ api */

app.get('/api/health', (req, res) => res.json({ ok: true }));

app.get('/api/family', (req, res) => res.json(readData()));

app.post('/api/people', (req, res) => {
  const person = cleanPerson(req.body);
  if (!person.name) return res.status(400).json({ error: 'A name is required.' });

  const data = readData();
  const id = newId();
  data.people.push({ id, ...person });
  writeData(data);
  res.status(201).json(findPerson(data, id));
});

app.put('/api/people/:id', (req, res) => {
  const data = readData();
  const existing = findPerson(data, req.params.id);
  if (!existing) return res.status(404).json({ error: 'That person was not found.' });

  const person = cleanPerson(req.body);
  if (!person.name) return res.status(400).json({ error: 'A name is required.' });

  person.parents = person.parents.filter(x => x !== existing.id);
  person.spouses = person.spouses.filter(x => x !== existing.id);

  Object.assign(existing, person);
  writeData(data);
  res.json(existing);
});

app.delete('/api/people/:id', (req, res) => {
  const data = readData();
  const existing = findPerson(data, req.params.id);
  if (!existing) return res.status(404).json({ error: 'That person was not found.' });

  data.people = data.people.filter(p => p.id !== existing.id);
  detach(data, existing.id);
  writeData(data);
  res.json({ ok: true, deleted: existing.id });
});

app.put('/api/family', (req, res) => {
  const body = req.body || {};
  if (!Array.isArray(body.people)) {
    return res.status(400).json({ error: 'Expected { meta, people: [...] }.' });
  }

  const seen = new Set();
  const people = [];
  for (const raw of body.people) {
    if (!raw || typeof raw !== 'object') continue;
    const id = typeof raw.id === 'string' && raw.id ? raw.id : newId();
    if (seen.has(id)) continue;
    seen.add(id);
    people.push({ id, ...cleanPerson(raw) });
  }

  // Drop references that point at people who are not in the file.
  people.forEach(p => {
    p.parents = p.parents.filter(x => seen.has(x));
    p.spouses = p.spouses.filter(x => seen.has(x));
  });

  const data = {
    meta: body.meta && typeof body.meta === 'object'
      ? { title: String(body.meta.title || '').slice(0, 160), description: String(body.meta.description || '').slice(0, 600) }
      : {},
    people
  };
  writeData(data);
  res.json(data);
});

/* -------------------------------------------------------- safety + start */

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found.' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  const bad = err && (err.type === 'entity.parse.failed' || err instanceof SyntaxError);
  res.status(bad ? 400 : 500).json({ error: bad ? 'The request body was not valid JSON.' : 'Something went wrong.' });
});

if (!fs.existsSync(DATA_FILE)) writeData({ meta: { title: 'Family Tree' }, people: [] });

app.listen(PORT, () => {
  console.log(`\n  Family tree running -> http://localhost:${PORT}\n`);
});
