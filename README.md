# Intel Fusion Dashboard

## Project Structure

```
intel-dashboard/
│
├── frontend/              ← Open index.html in browser (no server needed)
│   ├── index.html         ← Page structure (HTML only, no logic)
│   ├── style.css          ← All colors, layout, and visual styling
│   └── app.js             ← All logic: map, file parsing, markers, sidebar
│
├── backend-python/        ← Optional Python server (Flask)
│   └── server.py
│
└── backend-node/          ← Optional Node.js server (Express)
    └── server.js
```

---

## How to Run

### Frontend only (simplest — no server needed)
Just open `frontend/index.html` in any browser.

### With Python backend
```bash
pip install flask flask-cors
python backend-python/server.py
# Visit http://localhost:5000
```

### With Node.js backend
```bash
cd backend-node
npm init -y
npm install express cors multer
node server.js
# Visit http://localhost:5000
```

---

## What Each File Does

| File | Role | Contains |
|---|---|---|
| `index.html` | Structure | Divs, buttons, map container — no styling or logic |
| `style.css` | Appearance | Colors, layout, fonts, responsive rules |
| `app.js` | Behaviour | Map setup, file parsing, markers, click handlers |
| `server.py` | Backend (Python) | File upload API, CSV/JSON/image parsing |
| `server.js` | Backend (Node) | Same as above but in JavaScript |

---

## CSV Format Example

```csv
title,lat,lng,type,meta
"Baghdad node",33.3406,44.4009,OSINT,"Activity detected"
"Kabul report",34.5553,69.2075,HUMINT,"Field agent report"
"Tehran image",35.6892,51.3890,IMINT,"Facility expansion"
```

## JSON Format Example

```json
[
  { "title": "Baghdad", "lat": 33.34, "lng": 44.40, "type": "OSINT",  "meta": "Signal intercept" },
  { "title": "Kabul",   "lat": 34.55, "lng": 69.20, "type": "HUMINT", "meta": "Field report"     }
]
```

---

## Tech Stack

| Layer | Technology | Why |
|---|---|---|
| Map | Leaflet.js | Free, no API key, easy markers |
| Frontend | HTML + CSS + Vanilla JS | Simple, readable, no build step |
| Backend | Flask (Python) or Express (Node) | File upload handling |
| File parsing | Built-in (JS/Python) | CSV and JSON parsed without extra libraries |
