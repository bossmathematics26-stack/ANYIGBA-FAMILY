'use strict';

/**
 * Family Tree server with login + relationship checker
 * ------------------
 * Serves the static site from /public and exposes a JSON API.
 * Reads and writes /public/family.json (the single source of truth).
 *
 * API:
 *   GET    /api/family            -> { meta, people[] }  (public - view only)
 *   GET    /api/check-auth        -> { authenticated, username }
 *   POST   /api/people            -> create one person       (auth required)
 *   PUT    /api/people/:id        -> update one person       (auth required)
 *   DELETE /api/people/:id        -> delete one person         (auth required)
 *   PUT    /api/family            -> replace the whole tree    (auth required)
 *   GET    /login                 -> login form
 *   POST   /api/login             -> authenticate session
 *   GET    /logout                -> destroy session
 */

const fs = require('fs');
const path = require('path');
const express = require('express');
const session = require('express-session');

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
app.use(session({
  secret: 'family-tree-admin-2026',
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 24 * 60 * 60 * 1000 } // 1 day
});

// --- Simple auth: check endpoint (used by the app) ---
app.get('/api/check-auth', (req, res) => {
  if (req.session && req.session.authenticated) {
    return res.json({ authenticated: true, username: req.session.username || 'admin' });
  }
  res.json({ authenticated: false });
});

// --- Protect only the write API routes ---
function ensureWriter(req, res, next) {
  if (req.session && req.session.authenticated) {
    return next();
  }
  res.status(401).json({ error: 'Authentication required.' });
}

// Keep /api/family public (anyone can view), but protect mutations:
app.post('/api/people', ensureWriter);
app.put('/api/people/:id', ensureWriter);
app.delete('/api/people/:id', ensureWriter);

// Keep /api/family open for GET (viewing)
app.get('/api/family', (req, res) => res.json(readData()));

// --- Login / logout ---
app.get('/login', (req, res) => {
  const error = req.query.error || '';
  res.send(`
<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Family Tree Login</title>
<style>
  body { font-family: system-ui, sans-serif; background: #f6f3ec; display: grid; place-items: center; height: 100vh; margin: 0; }
  .form { background: #fff; border: 1px solid #e6dfd1; border-radius: 12px; padding: 2.5rem; width: 320px; box-shadow: 0 6px 20px rgba(33,48,58,.12); }
  h2 { margin-top: 0; padding-bottom: 1rem; border-bottom: 1px solid #e6dfd1; }
  input { width: 100%; padding: 10px; margin: 8px 0; border: 1px solid #d8cfbd; border-radius: 6px; }
  button { width: 100%; padding: 10px; margin-top: 10px; background: #2c6e63; color: #fff; border: 0; border-radius: 6px; font-weight: 600; cursor: pointer; }
  button:hover { background: #1f5049; }
  .err { color: #b3402f; margin-top: 10px; font-size: 12px; }
  a { display: block; margin-top: 10px; color: #2c6e63; text-decoration: none; font-size: 13px; }
</style></head>
<body>
  <div class="form">
    <h2>Family Tree Login</h2>
    <form onsubmit="document.getElementById('loginForm').submit(); return false;">
      <input type="text" name="username" placeholder="Username" required>
      <input type="password" name="password" placeholder="Password" required>
      <button type="submit">Sign in</button>
    </form>
    <div class="err" id="err" style="display:none;"></div>
    <a href="javascript:history.back()">← Back</a>
  </div>
  <script>
    const form = document.querySelector('form');
    const err = document.getElementById('err');
    form.addEventListener('submit', async e => {
      err.style.display = 'none';
      const resp = await fetch('/api/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username: form.username.value, password: form.password.value })
      });
      const data = await resp.json();
      if (data.ok) { window.location.href = '/' }
      else { err.style.display = 'block'; err.textContent = data.error || 'Invalid credentials'; }
    });
  </script>
</body></html>
  `);
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  if (username === 'admin' && password === 'family2026') {
    req.session.authenticated = true;
    req.session.username = username;
    return res.json({ ok: true });
  }
  res.status(401).json({ error: 'Invalid credentials.' });
});

app.get('/logout', (req, res) => {
  req.session.destroy();
  res.redirect('/');
});

// --- Data functions ---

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
  fs.renameSync(tmp, DATA_FILE);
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

function detach(data, id) {
  data.people.forEach(p => {
    p.parents = (p.parents || []).filter(x => x !== id);
    p.spouses = (p.spouses || []).filter(x => x !== id);
  });
}

function findPerson(data, id) {
  return data.people.find(p => p.id === id);
});

// --- API routes ---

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

app.put('/api/family', ensureWriter, (req, res) => {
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

// --- Login / logout routes (defined above) ---

/* -------------------------------------------------------- safety + start */

if (!fs.existsSync(DATA_FILE)) writeData({ meta: { title: 'Family Tree' }, people: [] });

app.listen(PORT, () => {
  console.log(`\n  Family tree running -> http://localhost:${PORT}\n`);
});