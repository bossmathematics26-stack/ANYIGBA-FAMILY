# Family Tree

An interactive family tree website the whole family can open from a phone, tablet or
computer — no install, no account.

**Tree view** (expandable branches, click anyone for their profile) · **Person
profiles** · **Search & filter** by name, generation or surname · **Add / edit /
delete** members · **Timeline** of every recorded date · **Export / import** JSON.

---

## 1. Run it locally

```powershell
npm install
npm start
```

Open <http://localhost:3000>.

Every change you make is written to `public/family.json` — that single file is the
whole family tree, and it doubles as your backup.

---

## 2. Let family members access it

### Option A — live editing (everyone sees everyone's changes)

Host the Express server on a free tier. Any of these work:

| Service | Notes |
|---|---|
| **Render** | New → Web Service → connect this folder → Build `npm install`, Start `npm start` |
| **Railway** | `railway init` then `railway up` |
| **Fly.io** | `fly launch` (accepts the generated config) |
| **A PC at home** | `npm start` and share `http://your-ip:3000` on the same Wi-Fi |

Then send the family the URL it prints or the one the host gives you.

> **Important:** on these hosts the data lives on the server, so it resets on a
> redeploy unless you attach a persistent disk. Use **⋯ → Export JSON** regularly
> and keep the file somewhere safe — it's the entire tree in one file.

### Option B — free static hosting (read-only sharing)

The same `public/` folder runs with **no server at all**:

```powershell
# just open it
start public\index.html
```

or drop the contents of `public/` onto **GitHub Pages**, **Netlify** or **Vercel**.

In this mode everyone sees the published tree, but edits are saved only in the
browser that made them (the yellow banner says so). It's perfect for sharing a
read-only tree; use Option A when the whole family needs to edit together.

---

## 3. Using it

| | |
|---|---|
| **Click a card** | Opens that person's full profile (Edit, Delete, family links) |
| **Double-click a card** | Edit that person directly |
| **Pill under a parent's card** | Fold / unfold that branch (number = children) |
| **Search** | Matches names, stories, places, jobs and milestones. Press <kbd>Enter</kbd> to jump to the first match |
| **Generation / surname dropdowns** | Narrow the tree, timeline and people list at once |
| **Fit / ±** | Zoom the tree; drag the background to pan |
| **Timeline tab** | Every recorded date, oldest first |
| **People tab** | Everyone in a grid, sorted by generation |
| **Share** | Copies the link and explains what your family will see |
| **⋯ menu** | Rename, export, import, expand/fold all branches |

### Adding people

**Add person** → fill in a name (required) plus anything you know. Link **parents**
and **partners** with the checkboxes, and add milestones such as weddings,
graduations or moves. Relationships appear immediately as connectors in the tree.

You don't have to add top-down: add a grandchild first, then go back and add their
parents — the tree reorganises itself automatically.

---

## 4. Files

```
server.js            Express server + JSON API
public/
  index.html         Page structure
  styles.css         All styling
  app.js             Layout engine, views, search, editing
  family.json        ← the family tree (source of truth + your backup)
package.json
```

### The data format

```jsonc
{
  "meta": { "title": "The Bennett Family", "description": "…" },
  "people": [
    {
      "id": "p1",
      "name": "Grace Bennett",
      "gender": "female",          // "female" | "male" | "other" | ""
      "birth": "1935-01-27",       // full date, year+month, or just "1935"
      "death": "",                 // blank = living
      "birthPlace": "Enugu, Nigeria",
      "deathPlace": "",
      "occupation": "Nurse",
      "wedding": "1956-12-01",
      "photo": "https://…/photo.jpg",
      "bio": "A few lines about them…",
      "parents": ["p19", "p20"],   // ids of parents
      "spouses": ["p1"],           // ids of partners
      "events": [ { "date": "1962-03-15", "label": "Joined Bristol General" } ]
    }
  ]
}
```

`children` are never stored — they're derived from `parents`, so a child only needs
to be listed once.

### API

```
GET    /api/family        read the whole tree
POST   /api/people        add one person
PUT    /api/people/:id    update one person
DELETE /api/people/:id    delete one (cleans up references everywhere else)
PUT    /api/family        replace the whole tree (import)
```

---

## 5. Tips for a tree that lasts

- **Export often.** ⋯ → Export JSON. It's your backup and your way to move hosts.
- **Add photos** by pasting an image URL (an album on Google Photos or Flickr set
  to "anyone with the link" works well).
- **Dates can be partial** — `1985`, `1985-07` or `1985-07-19` all sort correctly.
- **Deleting someone** keeps their children in the tree; only the link is removed.
- Sample data ships with the app so you can see how it works. Select everyone and
  delete, or import your own file, to start your own.
