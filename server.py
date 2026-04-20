# ============================================================
#  INTEL FUSION DASHBOARD — server.py  (Python / Flask backend)
#  
#  PURPOSE:
#  This server receives uploaded files from the browser,
#  parses them on the server side, and returns clean JSON.
#  The frontend then uses that JSON to place markers on the map.
#
#  WHY A BACKEND?
#  - In production, you may store nodes in a real database (MongoDB, PostgreSQL)
#  - The backend can validate, enrich, or transform data before sending to UI
#  - Keeps parsing logic in one place (Python is great for data tasks)
#
#  HOW TO RUN:
#  1. pip install flask flask-cors
#  2. python server.py
#  3. Open http://localhost:5000 in your browser
#
#  API ROUTES:
#  POST /upload     — Upload a CSV, JSON, or image file
#  GET  /nodes      — Get all saved nodes
#  DELETE /nodes    — Clear all saved nodes
# ============================================================

from flask import Flask, request, jsonify
from flask_cors import CORS   # allows the HTML frontend to call this API
import csv
import json
import io
import base64
import random
import time

# ── Create Flask app ──────────────────────────────────────────
app = Flask(__name__)
CORS(app)   # allow cross-origin requests (frontend is on a different port)

# ── In-memory "database" (resets when server restarts) ────────
# In a real project, replace this with MongoDB / SQLite / PostgreSQL
nodes_store = []


# ── HELPER: Generate a unique ID ──────────────────────────────
def make_id():
    return int(time.time() * 1000) + random.randint(0, 999)


# ── HELPER: Normalise intel type ──────────────────────────────
def normalise_type(raw_type):
    t = (raw_type or 'OSINT').upper().strip()
    if t not in ('OSINT', 'HUMINT', 'IMINT'):
        return 'OSINT'   # default fallback
    return t


# ── ROUTE: POST /upload ───────────────────────────────────────
@app.route('/upload', methods=['POST'])
def upload_file():
    """
    Accepts a file upload from the browser form.
    Parses CSV / JSON / image and returns a list of node objects.

    Request:  multipart/form-data  with a field called 'file'
    Response: { "nodes": [ {...}, {...} ] }
    """
    if 'file' not in request.files:
        return jsonify({'error': 'No file part in request'}), 400

    file = request.files['file']
    filename = file.filename.lower()

    # ── Parse CSV ─────────────────────────────────────────────
    if filename.endswith('.csv'):
        new_nodes = parse_csv(file)

    # ── Parse JSON ────────────────────────────────────────────
    elif filename.endswith('.json'):
        new_nodes = parse_json(file)

    # ── Handle image files ────────────────────────────────────
    elif filename.endswith(('.jpg', '.jpeg', '.png', '.gif')):
        new_nodes = parse_image(file)

    else:
        return jsonify({'error': 'Unsupported file type'}), 400

    # Save parsed nodes to our in-memory store
    nodes_store.extend(new_nodes)

    return jsonify({'nodes': new_nodes, 'total': len(nodes_store)})


# ── ROUTE: GET /nodes ─────────────────────────────────────────
@app.route('/nodes', methods=['GET'])
def get_nodes():
    """
    Returns all saved nodes.
    Frontend calls this on page load to restore previous state.
    """
    return jsonify({'nodes': nodes_store})


# ── ROUTE: DELETE /nodes ──────────────────────────────────────
@app.route('/nodes', methods=['DELETE'])
def clear_nodes():
    """Clears all saved nodes from memory."""
    nodes_store.clear()
    return jsonify({'message': 'All nodes cleared', 'total': 0})


# ── PARSER: CSV ───────────────────────────────────────────────
def parse_csv(file):
    """
    Reads a CSV file and converts each row into a node dict.

    Expected columns (flexible naming):
      title / name / label
      lat   / latitude  / y
      lng   / lon / longitude / x
      type  (OSINT | HUMINT | IMINT)
      meta  / description / info
    """
    content = file.read().decode('utf-8')
    reader  = csv.DictReader(io.StringIO(content))
    nodes   = []

    for i, row in enumerate(reader):
        # Lowercase all keys to handle different capitalisations
        row = {k.strip().lower(): v.strip() for k, v in row.items()}

        # Try to find lat/lng under multiple possible column names
        lat = _get_float(row, ['lat', 'latitude', 'y'])
        lng = _get_float(row, ['lng', 'lon', 'longitude', 'x'])

        if lat is None or lng is None:
            continue   # skip rows with no valid coordinates

        nodes.append({
            'id':    make_id() + i,
            'title': row.get('title') or row.get('name') or row.get('label') or f'Node {i+1}',
            'lat':   lat,
            'lng':   lng,
            'type':  normalise_type(row.get('type', 'OSINT')),
            'meta':  row.get('meta') or row.get('description') or row.get('info') or '',
            'img':   None,
        })

    return nodes


# ── PARSER: JSON ──────────────────────────────────────────────
def parse_json(file):
    """
    Reads a JSON file. Supports three shapes:
      1. Array of objects: [ {...}, {...} ]
      2. GeoJSON FeatureCollection
      3. Object with a "nodes" key: { "nodes": [...] }
    """
    content = json.loads(file.read().decode('utf-8'))
    nodes   = []

    # Normalise to a flat list
    if isinstance(content, list):
        items = content
    elif 'features' in content:
        # GeoJSON — merge geometry into properties
        items = []
        for f in content['features']:
            item = dict(f.get('properties', {}))
            coords = f.get('geometry', {}).get('coordinates', [])
            if len(coords) >= 2:
                item['lng'] = coords[0]
                item['lat'] = coords[1]
            items.append(item)
    elif 'nodes' in content:
        items = content['nodes']
    else:
        items = [content]

    for i, item in enumerate(items):
        lat = _get_float(item, ['lat', 'latitude', 'y'])
        lng = _get_float(item, ['lng', 'lon', 'longitude', 'x'])
        if lat is None or lng is None:
            continue

        nodes.append({
            'id':    make_id() + i,
            'title': item.get('title') or item.get('name') or item.get('label') or f'Node {i+1}',
            'lat':   lat,
            'lng':   lng,
            'type':  normalise_type(item.get('type', 'OSINT')),
            'meta':  item.get('meta') or item.get('description') or item.get('info') or '',
            'img':   None,
        })

    return nodes


# ── PARSER: Image ─────────────────────────────────────────────
def parse_image(file):
    """
    Converts an uploaded image to a base64 string and creates
    one IMINT node with a random location.
    """
    image_bytes  = file.read()
    b64_string   = base64.b64encode(image_bytes).decode('utf-8')
    ext          = file.filename.rsplit('.', 1)[-1].lower()
    mime         = 'image/jpeg' if ext in ('jpg', 'jpeg') else f'image/{ext}'
    data_url     = f'data:{mime};base64,{b64_string}'

    # Random coordinates so the image node appears somewhere visible
    lat = round(random.uniform(-60, 60), 4)
    lng = round(random.uniform(-160, 160), 4)

    return [{
        'id':    make_id(),
        'title': file.filename,
        'lat':   lat,
        'lng':   lng,
        'type':  'IMINT',
        'meta':  'Uploaded satellite / aerial image',
        'img':   data_url,   # passed back to browser for display in popup
    }]


# ── HELPER: Extract float from a dict with multiple key options ─
def _get_float(d, keys):
    """Try each key in order; return the first valid float, or None."""
    for key in keys:
        val = d.get(key)
        if val is not None:
            try:
                return float(val)
            except (ValueError, TypeError):
                pass
    return None


# ── START SERVER ──────────────────────────────────────────────
if __name__ == '__main__':
    print('Intel Dashboard API running at http://localhost:5000')
    app.run(debug=True, port=5000)
    # debug=True  → auto-reloads when you edit this file (development only)
    # port=5000   → matches the fetch() calls in app.js
