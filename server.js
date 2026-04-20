// ============================================================
//  INTEL FUSION DASHBOARD — server.js  (Node.js / Express backend)
//
//  PURPOSE: Same as the Python server but written in JavaScript.
//  Use whichever language you're more comfortable with.
//
//  HOW TO RUN:
//  1. npm init -y
//  2. npm install express cors multer
//  3. node server.js
//  4. Open http://localhost:5000 in your browser
//
//  PACKAGES USED:
//  express  — HTTP server framework (like Flask for Python)
//  cors     — allow the HTML frontend to call this API
//  multer   — handles multipart/form-data (file uploads)
//
//  API ROUTES:
//  POST   /upload  — Upload a CSV, JSON, or image file
//  GET    /nodes   — Get all saved nodes
//  DELETE /nodes   — Clear all nodes
// ============================================================

const express = require('express');
const cors    = require('cors');
const multer  = require('multer');
const path    = require('path');

const app = express();

// ── Middleware setup ─────────────────────────────────────────
app.use(cors());              // allow browser to call from different port
app.use(express.json());      // parse JSON request bodies

// ── Multer: store uploaded files in memory (as Buffer) ───────
// Alternative: use multer.diskStorage() to save files to disk
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },   // 10 MB max
});

// ── In-memory node store (resets on server restart) ──────────
// In production: replace with MongoDB, SQLite, or PostgreSQL
let nodesStore = [];


// ── HELPER: Generate a unique ID ─────────────────────────────
function makeId() {
  return Date.now() + Math.floor(Math.random() * 1000);
}

// ── HELPER: Normalise intel type ─────────────────────────────
function normaliseType(raw) {
  const t = (raw || 'OSINT').toUpperCase().trim();
  return ['OSINT', 'HUMINT', 'IMINT'].includes(t) ? t : 'OSINT';
}

// ── HELPER: Get float from object with multiple key options ───
function getFloat(obj, keys) {
  for (const key of keys) {
    const val = obj[key];
    if (val !== undefined && val !== null && val !== '') {
      const n = parseFloat(val);
      if (!isNaN(n)) return n;
    }
  }
  return null;
}


// ── ROUTE: POST /upload ──────────────────────────────────────
app.post('/upload', upload.single('file'), (req, res) => {
  /*
    upload.single('file') — tells Multer to read the field named 'file'
    After Multer runs, req.file is available with:
      req.file.originalname — original filename
      req.file.buffer       — file contents as a Node.js Buffer
      req.file.mimetype     — e.g. 'text/csv' or 'image/jpeg'
  */
  if (!req.file) {
    return res.status(400).json({ error: 'No file uploaded' });
  }

  const name = req.file.originalname.toLowerCase();
  let newNodes = [];

  try {
    if (name.endsWith('.csv')) {
      newNodes = parseCSV(req.file.buffer.toString('utf8'));
    } else if (name.endsWith('.json')) {
      newNodes = parseJSON(req.file.buffer.toString('utf8'));
    } else if (/\.(jpe?g|png|gif)$/.test(name)) {
      newNodes = parseImage(req.file);
    } else {
      return res.status(400).json({ error: 'Unsupported file type' });
    }
  } catch (err) {
    return res.status(500).json({ error: 'Parse error: ' + err.message });
  }

  nodesStore.push(...newNodes);
  res.json({ nodes: newNodes, total: nodesStore.length });
});


// ── ROUTE: GET /nodes ────────────────────────────────────────
app.get('/nodes', (req, res) => {
  // Returns all saved nodes — frontend calls this on page load
  res.json({ nodes: nodesStore });
});


// ── ROUTE: DELETE /nodes ─────────────────────────────────────
app.delete('/nodes', (req, res) => {
  nodesStore = [];
  res.json({ message: 'All nodes cleared', total: 0 });
});


// ── PARSER: CSV ──────────────────────────────────────────────
function parseCSV(text) {
  const lines   = text.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
  const nodes   = [];

  for (let i = 1; i < lines.length; i++) {
    // Handle quoted commas by splitting carefully
    const values = lines[i].split(',').map(v => v.trim().replace(/^"|"$/g, ''));

    // Build a key→value object from headers and values
    const row = {};
    headers.forEach((h, j) => { row[h] = values[j] || ''; });

    const lat = getFloat(row, ['lat', 'latitude', 'y']);
    const lng = getFloat(row, ['lng', 'lon', 'longitude', 'x']);
    if (lat === null || lng === null) continue;   // skip invalid rows

    nodes.push({
      id:    makeId() + i,
      title: row.title || row.name || row.label || `Node ${i}`,
      lat,
      lng,
      type:  normaliseType(row.type),
      meta:  row.meta || row.description || row.info || '',
      img:   null,
    });
  }

  return nodes;
}


// ── PARSER: JSON ─────────────────────────────────────────────
function parseJSON(text) {
  const data  = JSON.parse(text);
  const nodes = [];
  let items;

  if (Array.isArray(data)) {
    items = data;
  } else if (data.features) {
    // GeoJSON FeatureCollection
    items = data.features.map(f => ({
      ...f.properties,
      lat: f.geometry?.coordinates?.[1],
      lng: f.geometry?.coordinates?.[0],
    }));
  } else if (data.nodes) {
    items = data.nodes;
  } else {
    items = [data];
  }

  items.forEach((item, i) => {
    const lat = getFloat(item, ['lat', 'latitude', 'y']);
    const lng = getFloat(item, ['lng', 'lon', 'longitude', 'x']);
    if (lat === null || lng === null) return;

    nodes.push({
      id:    makeId() + i,
      title: item.title || item.name || item.label || `Node ${i + 1}`,
      lat,
      lng,
      type:  normaliseType(item.type),
      meta:  item.meta || item.description || item.info || '',
      img:   null,
    });
  });

  return nodes;
}


// ── PARSER: Image ────────────────────────────────────────────
function parseImage(file) {
  // Convert buffer to base64 data URL so the browser can display it
  const base64   = file.buffer.toString('base64');
  const dataUrl  = `data:${file.mimetype};base64,${base64}`;

  const lat = +(Math.random() * 120 - 60).toFixed(4);
  const lng = +(Math.random() * 320 - 160).toFixed(4);

  return [{
    id:    makeId(),
    title: file.originalname,
    lat,
    lng,
    type:  'IMINT',
    meta:  'Uploaded satellite / aerial image',
    img:   dataUrl,
  }];
}


// ── START SERVER ─────────────────────────────────────────────
const PORT = 5000;
app.listen(PORT, () => {
  console.log(`Intel Dashboard API running at http://localhost:${PORT}`);
  console.log('Routes:');
  console.log('  POST   /upload  — upload CSV / JSON / image');
  console.log('  GET    /nodes   — get all nodes');
  console.log('  DELETE /nodes   — clear all nodes');
});
