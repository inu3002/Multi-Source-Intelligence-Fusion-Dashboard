/* ============================================================
   INTEL FUSION DASHBOARD — app.js
   All interactivity: map setup, file parsing, markers, UI.
   ============================================================

   HOW IT WORKS (high-level flow):
   1. Page loads  → initMap() runs, creates Leaflet map
   2. User uploads a file → handleFile() decides CSV / JSON / Image
   3. Data is parsed into "node" objects
   4. Each node gets a marker on the map + a card in the sidebar
   5. Hover/Click on marker → popup shows details & image

   A "node" is a plain JS object that looks like:
   {
     id:    1234,          // unique number (timestamp)
     title: "Baghdad",     // display name
     lat:   33.34,         // latitude  (required for map)
     lng:   44.40,         // longitude (required for map)
     type:  "OSINT",       // OSINT | HUMINT | IMINT
     meta:  "Some notes",  // extra description
     img:   null           // base64 data URL (images only)
   }
   ============================================================ */


/* ── SECTION 1: GLOBAL STATE ───────────────────────────────── */

let map;                  // Leaflet map instance
let nodes    = [];        // Array of all node objects
let markers  = {};        // { nodeId: LeafletMarker } — lookup table
let activeId = null;      // ID of the currently selected node


/* ── SECTION 2: COLOUR HELPERS ─────────────────────────────── */

// Map each intel type to a hex colour (matches CSS variables)
const TYPE_COLOUR = {
  OSINT:   '#3b9eff',
  HUMINT:  '#4ade80',
  IMINT:   '#f59e0b',
  UNKNOWN: '#8892a4',
};

// Returns colour for a given type, falling back to UNKNOWN
function colourFor(type) {
  return TYPE_COLOUR[type] || TYPE_COLOUR.UNKNOWN;
}


/* ── SECTION 3: MAP INITIALISATION ─────────────────────────── */

function initMap() {
  // Create map centred at [lat=20, lng=0] with zoom level 2 (world view)
  map = L.map('map').setView([20, 0], 2);

  // Add OpenStreetMap tile layer (free, no API key needed)
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    attribution: '© OpenStreetMap contributors',
    maxZoom: 19,
  }).addTo(map);

  // Clicking anywhere on the map adds a manual HUMINT node
  map.on('click', function (event) {
    const lat = +event.latlng.lat.toFixed(5);
    const lng = +event.latlng.lng.toFixed(5);
    addNode({
      id:    Date.now(),
      title: 'Manual node',
      lat,
      lng,
      type:  'HUMINT',
      meta:  'Added by clicking the map',
      img:   null,
    });
  });

  // Support drag-and-drop files directly onto the map
  setupDragAndDrop();
}


/* ── SECTION 4: DRAG-AND-DROP ON MAP ───────────────────────── */

function setupDragAndDrop() {
  const mapEl = document.getElementById('map');

  // Highlight the map area when a file is dragged over it
  mapEl.addEventListener('dragover', function (e) {
    e.preventDefault();                      // required to allow drop
    mapEl.classList.add('drag-over');
  });

  mapEl.addEventListener('dragleave', function () {
    mapEl.classList.remove('drag-over');
  });

  // When the file is actually dropped, process it
  mapEl.addEventListener('drop', function (e) {
    e.preventDefault();
    mapEl.classList.remove('drag-over');
    Array.from(e.dataTransfer.files).forEach(handleFile);
  });
}


/* ── SECTION 5: FILE INPUT (UPLOAD BUTTON) ─────────────────── */

// Fires when the user picks files using the <input type="file">
document.getElementById('fileInput').addEventListener('change', function () {
  Array.from(this.files).forEach(handleFile);
  this.value = '';   // reset so the same file can be re-uploaded
});


/* ── SECTION 6: FILE HANDLER (ROUTER) ──────────────────────── */

// Decides what to do with a file based on its extension
function handleFile(file) {
  const name = file.name.toLowerCase();

  if (name.endsWith('.csv')) {
    readTextFile(file, parseCSV);            // read as text, then parse CSV
  } else if (name.endsWith('.json')) {
    readTextFile(file, parseJSON);           // read as text, then parse JSON
  } else if (/\.(jpe?g|png|gif)$/.test(name)) {
    readImageFile(file);                     // read as base64 image
  } else {
    alert('Unsupported file type. Please upload .csv, .json, or an image.');
  }
}

// Generic helper: read a file as plain text, then call a parser function
function readTextFile(file, parserFn) {
  const reader = new FileReader();
  reader.onload = function (e) {
    const nodes = parserFn(e.target.result);  // parse returns array of node objects
    nodes.forEach(addNode);
  };
  reader.readAsText(file);
}

// Reads an image file and creates one IMINT node with a random location
function readImageFile(file) {
  const reader = new FileReader();
  reader.onload = function (e) {
    // Random lat/lng so image nodes appear somewhere on the map
    const lat = +(Math.random() * 140 - 70).toFixed(4);
    const lng = +(Math.random() * 320 - 160).toFixed(4);
    addNode({
      id:    Date.now(),
      title: file.name,
      lat,
      lng,
      type:  'IMINT',
      meta:  'Uploaded satellite / aerial image',
      img:   e.target.result,    // base64 data URL shown in popup
    });
  };
  reader.readAsDataURL(file);
}


/* ── SECTION 7: CSV PARSER ──────────────────────────────────── */

/*
  Expected CSV format (first row = header):
  title,lat,lng,type,meta
  "Baghdad node",33.34,44.40,OSINT,"Activity detected"

  Flexible: also accepts latitude/longitude, lon, y/x as column names.
*/
function parseCSV(text) {
  const lines   = text.trim().split('\n');
  const headers = lines[0].split(',').map(h => h.trim().toLowerCase());

  return lines.slice(1)   // skip header row
    .map(function (line, index) {
      const values = line.split(',').map(v => v.trim().replace(/^"|"$/g, ''));

      // Build an object like { title: "...", lat: "33.34", ... }
      const row = {};
      headers.forEach((h, i) => { row[h] = values[i] || ''; });

      // Accept multiple common column name variants
      const lat = parseFloat(row.lat  || row.latitude  || row.y);
      const lng = parseFloat(row.lng  || row.lon || row.longitude || row.x);

      // Skip rows with missing/invalid coordinates
      if (isNaN(lat) || isNaN(lng)) return null;

      return {
        id:    Date.now() + index,
        title: row.title || row.name || row.label || `Node ${index + 1}`,
        lat,
        lng,
        type:  (row.type || 'OSINT').toUpperCase(),
        meta:  row.meta  || row.description || row.info || '',
        img:   null,
      };
    })
    .filter(Boolean);   // remove nulls (invalid rows)
}


/* ── SECTION 8: JSON PARSER ──────────────────────────────────── */

/*
  Supports three JSON shapes:

  1. Plain array:
     [ { "title": "...", "lat": 33.3, "lng": 44.4, "type": "OSINT" }, ... ]

  2. GeoJSON FeatureCollection:
     { "type": "FeatureCollection", "features": [ { "type": "Feature",
       "geometry": { "type": "Point", "coordinates": [lng, lat] },
       "properties": { "title": "...", "type": "OSINT" } }, ... ] }

  3. Object with a "nodes" key:
     { "nodes": [ ... ] }
*/
function parseJSON(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch (err) {
    alert('Invalid JSON file: ' + err.message);
    return [];
  }

  // Normalise to a flat array of raw items
  let items;
  if (Array.isArray(data)) {
    items = data;
  } else if (data.features) {
    // GeoJSON — merge geometry coordinates into properties
    items = data.features.map(function (f) {
      return Object.assign({}, f.properties, {
        lat: f.geometry && f.geometry.coordinates[1],
        lng: f.geometry && f.geometry.coordinates[0],
      });
    });
  } else if (data.nodes) {
    items = data.nodes;
  } else {
    items = [data];   // treat the whole object as a single node
  }

  return items
    .map(function (item, index) {
      const lat = parseFloat(item.lat || item.latitude  || item.y);
      const lng = parseFloat(item.lng || item.lon || item.longitude || item.x);
      if (isNaN(lat) || isNaN(lng)) return null;

      return {
        id:    Date.now() + index,
        title: item.title || item.name || item.label || `Node ${index + 1}`,
        lat,
        lng,
        type:  (item.type || 'OSINT').toUpperCase(),
        meta:  item.meta  || item.description || item.info || '',
        img:   null,
      };
    })
    .filter(Boolean);
}


/* ── SECTION 9: ADD A NODE TO MAP + SIDEBAR ─────────────────── */

function addNode(node) {
  // Prevent duplicate IDs
  if (nodes.find(n => n.id === node.id)) return;
  nodes.push(node);

  // Create and add the Leaflet marker
  const marker = L.marker([node.lat, node.lng], {
    icon: buildIcon(node.type),
  }).addTo(map);

  // Build popup HTML
  const imgHTML = node.img
    ? `<img src="${node.img}" class="popup-img" alt="IMINT image" />`
    : '';

  marker.bindPopup(`
    <div style="min-width:180px; font-size:13px; line-height:1.6">
      <strong style="font-size:14px">${node.title}</strong><br/>
      <span style="color:${colourFor(node.type)};font-size:11px;font-weight:600">${node.type}</span>
      <span style="color:#8892a4;font-size:11px"> · ${node.lat}, ${node.lng}</span>
      <p style="margin-top:6px;color:#c8d0dc">${node.meta || ''}</p>
      ${imgHTML}
    </div>
  `);

  // Hover → open popup automatically
  marker.on('mouseover', function () { marker.openPopup(); });

  // Click → select node (highlights card + flies map)
  marker.on('click', function () { selectNode(node.id); });

  // Store reference so we can remove it later
  markers[node.id] = marker;

  // Refresh the sidebar list and stats
  renderSidebar();
}


/* ── SECTION 10: CUSTOM MAP ICON ────────────────────────────── */

// Returns a Leaflet DivIcon (SVG circle) coloured by type
function buildIcon(type) {
  const colour = colourFor(type);

  // Outer ring (semi-transparent) + solid inner dot
  const svgString = `
    <svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28">
      <circle cx="14" cy="14" r="11"
        fill="${colour}" fill-opacity="0.2"
        stroke="${colour}" stroke-width="2"/>
      <circle cx="14" cy="14" r="5" fill="${colour}"/>
    </svg>
  `;

  return L.divIcon({
    className:   '',           // no default Leaflet white box
    html:        svgString,
    iconSize:    [28, 28],
    iconAnchor:  [14, 14],     // anchor at centre of icon
    popupAnchor: [0, -16],     // popup appears above icon
  });
}


/* ── SECTION 11: SELECT A NODE ──────────────────────────────── */

function selectNode(id) {
  activeId = id;
  const node = nodes.find(n => n.id === id);
  if (node) {
    // Smooth fly animation to this node's coordinates
    map.flyTo([node.lat, node.lng], 6, { duration: 1 });
    // Open its popup
    if (markers[id]) markers[id].openPopup();
  }
  renderSidebar();
}


/* ── SECTION 12: CLEAR ALL NODES ────────────────────────────── */

function clearAll() {
  nodes.forEach(function (node) {
    if (markers[node.id]) map.removeLayer(markers[node.id]);
  });
  nodes    = [];
  markers  = {};
  activeId = null;
  renderSidebar();
}


/* ── SECTION 13: RENDER SIDEBAR ─────────────────────────────── */

// Re-draws the sidebar node list and updates the stats numbers
function renderSidebar() {
  const listEl     = document.getElementById('nodesList');
  const countEl    = document.getElementById('nodeCount');
  const statOsint  = document.getElementById('statOsint');
  const statHumint = document.getElementById('statHumint');
  const statImint  = document.getElementById('statImint');

  // Update stats counters
  statOsint.textContent  = nodes.filter(n => n.type === 'OSINT').length;
  statHumint.textContent = nodes.filter(n => n.type === 'HUMINT').length;
  statImint.textContent  = nodes.filter(n => n.type === 'IMINT').length;
  countEl.textContent    = `${nodes.length} node${nodes.length !== 1 ? 's' : ''}`;

  // Show empty state message if no nodes exist
  if (nodes.length === 0) {
    listEl.innerHTML = `<p class="empty-msg">No nodes yet.<br/>Upload a file or click the map.</p>`;
    return;
  }

  // Build one card per node
  listEl.innerHTML = nodes.map(function (node) {
    const isActive = node.id === activeId ? 'active' : '';
    return `
      <div class="node-card ${isActive}" onclick="selectNode(${node.id})">
        <div class="node-card__title">
          <span class="node-card__dot"
            style="background:${colourFor(node.type)}"></span>
          ${node.title}
        </div>
        <div class="node-card__meta">
          ${node.type} &middot; ${node.lat}, ${node.lng}
        </div>
      </div>
    `;
  }).join('');
}


/* ── SECTION 14: SAMPLE DATA ─────────────────────────────────── */

// Loads 7 hardcoded demo nodes so the marker can demo immediately
function loadSampleData() {
  const sampleNodes = [
    { id: 1, title: 'Baghdad surveillance', lat: 33.3406, lng: 44.4009, type: 'OSINT',  meta: 'Social media activity spike detected'          },
    { id: 2, title: 'Kabul field report',   lat: 34.5553, lng: 69.2075, type: 'HUMINT', meta: 'Agent report: convoy movement at 0300 hours'   },
    { id: 3, title: 'Tehran satellite',     lat: 35.6892, lng: 51.3890, type: 'IMINT',  meta: 'Facility expansion visible in latest pass'     },
    { id: 4, title: 'Damascus signal',      lat: 33.5138, lng: 36.2765, type: 'OSINT',  meta: 'Radio intercept logged at 14:22 UTC'           },
    { id: 5, title: 'Beirut asset',         lat: 33.8886, lng: 35.4955, type: 'HUMINT', meta: 'Human source confirms port activity'           },
    { id: 6, title: 'Mosul aerial',         lat: 36.3350, lng: 43.1189, type: 'IMINT',  meta: 'Drone footage shows bridge crossing'           },
    { id: 7, title: 'Kyiv open source',     lat: 50.4501, lng: 30.5234, type: 'OSINT',  meta: 'Telegram channel: reported troop movements'   },
  ];

  sampleNodes.forEach(function (n) {
    addNode(Object.assign({ img: null }, n));   // ensure img field exists
  });

  // Zoom to the Middle East cluster
  map.flyTo([35, 45], 5, { duration: 1.5 });
}


/* ── SECTION 15: BOOT ────────────────────────────────────────── */

// Entry point — runs when the page finishes loading
window.addEventListener('DOMContentLoaded', function () {
  initMap();
});
