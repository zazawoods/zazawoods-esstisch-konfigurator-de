// ─── Interieur-Ansicht (KI-Bild des konfigurierten Tisches) ─────────────────
// Macht aus der gewählten Konfiguration ein realistisches Wohnraumfoto.
// Der Prompt entsteht komplett hier auf dem Server aus festen Listen; aus dem
// Browser kommen nur IDs, der 3D-Schnappschuss und optional ein Foto des eigenen
// Raums, nie freier Text. Raumfotos und ihre Ergebnisse werden nie gespeichert.
// Fertige Bilder in einem Wohnstil sammelt archiv.js für die interne Galerie.
//
// Railway-Variablen:
//   GEMINI_API_KEY        Pflicht. Ohne Schlüssel bleibt der Button im Shop ausgeblendet.
//   INTERIOR_MODEL        Standard gemini-nano-banana-2.1
//   INTERIOR_DAILY_LIMIT  Bilder pro Tag insgesamt (Standard 0 = kein Limit)
//   INTERIOR_THINKING     minimal | medium | high (Standard minimal: deutlich schneller)
//   Limit pro Gerät und Anschluss: siehe limit.js (5 Bilder in 24 Stunden)
// Schutz vor Bots: höchstens MAX_PARALLEL Bilder gleichzeitig pro Besucher.
const express = require('express');
const { createHash } = require('crypto');
const { existsSync, readFileSync } = require('fs');
const { readFile, writeFile, mkdir, unlink } = require('fs/promises');
const path = require('path');
const archiv = require('./archiv');
const limit = require('./limit');

const ROOT = path.join(__dirname, '..');
const CACHE_DIR = '/tmp/interior';
const API_URL = process.env.INTERIOR_API_URL || 'https://generativelanguage.googleapis.com/v1beta/interactions';
const MODEL = process.env.INTERIOR_MODEL || 'gemini-nano-banana-2.1';
const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const THINKING = ['minimal', 'medium', 'high'].includes(process.env.INTERIOR_THINKING) ? process.env.INTERIOR_THINKING : 'minimal';
const DAILY_LIMIT = num(process.env.INTERIOR_DAILY_LIMIT, 0);
const MAX_PARALLEL = 3;
const PROMPT_VERSION = 3; // erhöhen, wenn der Prompt geändert wird (leert den Bild-Cache)

const slug = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const SHAPES = {
  'rectangle': 'rectangle with four straight sides',
  'oval': 'ellipse (true oval)',
  'danish-oval': 'soft barrel shape: long sides bow outwards in a gentle arc, the two ends are short and nearly straight, corners are rounded',
  'round': 'perfect circle',
  'organic': 'asymmetric organic pebble shape: one end is clearly broader and rounder, the other end tapers, one long side bulges more than the other, there are no straight sides and no corners',
  'bootsform': 'boat shape: the long sides bow gently outwards, the short ends are slightly curved, corners softly rounded',
  'halfrond': 'stadium shape: two straight parallel long sides and full semicircular ends'
};
const EDGES = {
  standaard: 'straight square edge',
  facet: 'Swiss edge: the underside is bevelled inwards so the visible edge looks slim',
  boomstam: 'natural live edge along the two long sides, straight short ends'
};
const POWDER = {
  black: 'matt black', // einzige Farbe im normalen Konfigurator; ral… nur mit ?ral=1
  ral9005: 'matt black (RAL 9005)', ral7016: 'matt anthracite (RAL 7016)', ral7035: 'matt light grey (RAL 7035)', ral9016: 'matt white (RAL 9016)',
  ral1015: 'matt light ivory (RAL 1015)', ral8017: 'matt chocolate brown (RAL 8017)', ral6009: 'matt fir green (RAL 6009)', ral7039: 'matt quartz grey (RAL 7039)'
};
const STYLES = {
  skandi: 'bright Scandinavian dining room, white walls, light floor, linen curtains, a few plants, soft daylight',
  modern: 'contemporary German new-build dining room, plaster walls, large windows to a garden, calm neutral colours, natural daylight',
  loft: 'industrial loft with exposed brick, concrete and black steel windows, warm wooden floor, daylight',
  landhaus: 'modern country house dining room, warm white walls, wooden beams, natural stone floor, cosy late afternoon light'
};

// c = eine Basis in der Mitte, p = Paar an den Enden, s = drei Säulen
const LEGS = {};
const addLegs = (kind, wood, names) => names.forEach((n) => { LEGS[slug(n)] = { name: n, kind, wood }; });
addLegs('c', false, ['Spider Tischgestell (S)', 'Spider Tischgestell (M)', 'Spider Tischgestell (L)', 'Konisches Spidertischgestell',
  'V Tischgestell', 'Doppel V-Tischgestell', 'Vario Tischgestell', 'Aeris Tischgestell', 'Felix Tischgestell',
  'Spider Gestell - Schmal (Rund)', 'Spider Gestell (rund)']);
addLegs('c', true, ['Ovale Holzsäule aus Stäbchenholz, Eiche', 'Konische Holzsäule aus Eichenholz', 'Aeris Tischgestell aus Eichenholz',
  'Konisches Spidertischgestell aus Eichenholz', 'Runde Holzsäule aus Stäbchenholz, Eiche']);
addLegs('p', false, ['Thorn Tischgestelle (Satz)', 'Drone Tischbeine (Satz)', 'Butterfly Tischgestell (Satz)', 'Stahlwangen Tischgestell (Satz)',
  'Stahlwangen Tischgestell (S) (Satz)', 'U Tischgestell (Satz)', 'U Tischgestell (M) (Satz)', 'U Tischgestell (schmal) (Satz)',
  'X Tischgestell (Satz)', 'A Tischgestell (Satz)', 'Trapezium Tischgestell (Satz)']);
addLegs('p', true, ['Ovale Tischgestelle aus Eiche-Stäbchenholz (Satz)', 'Butterfly Tischbeine aus Eichenholz (Satz) (A)',
  'Halbrunde Tischbeine aus Eichenholz (Satz) (A)']);
addLegs('s', true, ['Runde Holzsäule aus Eichenholz (Satz)']);

// Farb-ID → Name + Musterbild, Namen aus config.js; Muster = verkleinerte Konfigurator-Texturen.
const COLORS = {};
{
  const src = readFileSync(path.join(ROOT, 'configurator', 'js', 'config.js'), 'utf8');
  const re = /\{ id: '([\w-]+)',\s*name: '([^']+)',\s*file: `[^`]*`,\s*swatchImg: `\$\{BASE_PATH\}\/(configurator\/textures\/oak-swatch\/[^`]+)`/g;
  let m;
  while ((m = re.exec(src))) COLORS[m[1]] = { name: m[2], file: path.join(__dirname, 'colors', `${m[1]}.jpg`) };
}

const BEISPIELE = [
  { shape: 'halfrond', leg: 'ovale-holzsaeule-aus-staebchenholz-eiche', color: 'natural', file: 'ovale-saeule.jpg' },
  { shape: 'rectangle', leg: 'butterfly-tischbeine-aus-eichenholz-satz-a', color: 'chocolate', file: 'butterfly.jpg' },
  { shape: 'rectangle', leg: 'thorn-tischgestelle-satz', color: 'pure', file: 'thorn.jpg' }
];

function parseConfig(b) {
  if (!b || typeof b !== 'object') return null;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const leg = slug(String(b.leg || '').slice(0, 120));
  const L = Math.round(Number(b.length)), W = Math.round(Number(b.width)), T = Number(b.thickness);
  if (!has(SHAPES, b.shape) || !has(COLORS, b.color) || !has(EDGES, b.edge) || !has(STYLES, b.style) || !has(LEGS, leg)) return null;
  if (!(L >= 80 && L <= 500) || !(W >= 60 && W <= 250) || !(T >= 1 && T <= 12)) return null;
  const powder = has(POWDER, b.powder) ? b.powder : 'black';
  return { shape: b.shape, color: b.color, edge: b.edge, style: b.style, leg, length: L, width: W, thickness: T,
    powder: LEGS[leg].wood ? null : powder };
}

function buildPrompt(c, room) {
  const leg = LEGS[c.leg], round = c.shape === 'round';
  const position = {
    c: 'The base is exactly ONE single piece standing in the centre under the tabletop. Never split it into two bases and never add extra legs.',
    p: 'The base is a PAIR: exactly two identical bases, one near each short end, with open space between them.',
    s: 'The base is a set of exactly THREE separate round columns arranged in a triangle, as in the round-table views of image 2.'
  }[leg.kind];
  const colour = leg.wood
    ? `The base is solid oak in exactly the same oil finish and colour as the tabletop (image 3), even though image 2 shows another oak tone. No black or metal parts are visible.`
    : `The base is powder-coated steel in ${POWDER[c.powder]}. Change only its colour, never its shape.`;
  const chairs = round ? 'Matching chairs stand evenly around the table.'
    : leg.kind === 'p' ? 'Matching chairs stand only along the two long sides, none at the short ends.'
      : 'Matching chairs stand around the table.';
  return [
    room ? 'Edit the photo of the customer\'s real room (image 4): place the dining table described below into it, photorealistically.'
      : 'Create ONE photorealistic interior photo of the dining table described below in a real, lived-in home.',
    '',
    'REFERENCE IMAGES',
    'Image 1: two 3D views of the exact table. Upper half: three-quarter view. Lower half: view from straight above. The view from above defines the outline of the tabletop: copy its curves, asymmetry, corner radii and length-to-width ratio exactly, seen in perspective. The upper half shows proportions and the position of the base.',
    'Image 2: several views of the real base. Use it as the only source for the design of the base. If images 1 and 2 differ in the details of the base, image 2 wins.',
    'Image 3: colour sample of the oiled oak surface.',
    ...(room ? ['Image 4: the customer\'s room. This is the photo to edit.'] : []),
    '',
    'TABLETOP',
    `Shape: ${SHAPES[c.shape]}. The outline in the lower half of image 1 is binding.`,
    round ? `Diameter ${c.length} cm, ${c.thickness} cm thick, total height 76 cm.` : `Size ${c.length} x ${c.width} cm, ${c.thickness} cm thick, total height 76 cm.`,
    `Edge: ${EDGES[c.edge]}.`,
    'Solid oak with a matt oil finish. Its colour is given only by image 3 (and image 1): match hue, saturation and brightness closely. Do not make it darker, redder or greyer.',
    '',
    'BASE (highest priority)',
    `${position} Keep the number of legs, angles, thickness and proportions of image 2. Do not redesign, simplify or replace it.`,
    colour,
    '',
    'SCENE',
    ...(room ? [
      'Keep the room of image 4 exactly as it is: same camera position, framing, walls, windows, doors, floor, furniture, decoration and light. Do not redecorate, tidy up or enlarge the room.',
      'If the room already has a dining table, replace that table with the new one and keep its chairs. Otherwise put the table on the free floor where a dining table makes sense and add no chairs.',
      'Take only the design of the table from images 1 and 2, not their viewing angle: turn the table so that its perspective matches the room.',
      'Use doors, windows and furniture to judge the scale, so that the table has its true size. Add natural contact shadows and reflections that match the light in the room.',
      'The whole table is visible and its base is not hidden.'
    ] : [
      `Setting: ${STYLES[c.style]}. Landscape photo from slightly above seated eye level, three-quarter view. The whole table is in the frame.`,
      `${chairs} The chairs leave the base clearly visible.`
    ]),
    'The tabletop is completely empty: nothing lies or stands on it.',
    room ? 'Add no people, no text, no logo, no watermark. No collage, no before/after view.' : 'No people, no text, no logo, no watermark, no collage.'
  ].join('\n');
}

// Bild aus der Antwort holen: letztes image-Element mit Base64-Daten.
function findImage(node) {
  let hit = null;
  (function walk(n) {
    if (!n || typeof n !== 'object') return;
    if (typeof n.data === 'string' && n.data.length > 1000 && (n.type === 'image' || /^image\//.test(n.mime_type || ''))) hit = n;
    for (const k of Object.keys(n)) walk(n[k]);
  })(node && (node.output_image || node.steps || node.outputs) ? { a: node.steps, b: node.outputs, c: node.output_image } : null);
  return hit;
}

async function callModel(c, snapshot, room) {
  const [legImg, colImg] = await Promise.all([readFile(path.join(__dirname, 'legs', `${c.leg}.jpg`)), readFile(COLORS[c.color].file)]);
  const img = (buf) => ({ type: 'image', mime_type: 'image/jpeg', data: buf.toString('base64') });
  const body = JSON.stringify({
    model: MODEL,
    input: [{ type: 'text', text: buildPrompt(c, !!room) }, img(snapshot), img(legImg), img(colImg), ...(room ? [img(room.buf)] : [])],
    generation_config: { thinking_level: THINKING },
    response_format: { type: 'image', aspect_ratio: room ? room.ratio : '16:9', image_size: '1K' }
  });
  let last = 'unbekannt';
  for (let attempt = 1; attempt <= 2; attempt++) {
    const t1 = Date.now();
    try {
      const r = await fetch(API_URL, {
        method: 'POST', body, signal: AbortSignal.timeout(90000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }
      });
      const text = await r.text();
      console.log(`[interior] API ${Date.now() - t1} ms, ${THINKING}, Versuch ${attempt}, HTTP ${r.status}`);
      if (r.ok) {
        const hit = findImage(JSON.parse(text));
        if (hit) return Buffer.from(hit.data, 'base64');
        last = 'Antwort ohne Bild';
      } else {
        last = `HTTP ${r.status} ${text.slice(0, 300)}`;
        if (r.status < 500 && r.status !== 429) break; // falscher Key/Anfrage: kein zweiter Versuch
      }
    } catch (e) { last = e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.message; }
    if (attempt === 1) await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(last);
}

// Größe aus dem JPEG-Header → nächstes Seitenverhältnis, das die API kennt.
const RATIOS = ['16:9', '3:2', '4:3', '1:1', '3:4', '2:3', '9:16'];
function parseRoom(v) {
  const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(v);
  const buf = m && Buffer.from(m[1], 'base64');
  if (!buf || buf.length < 5000 || buf.length > 3 * 1024 * 1024 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
  for (let i = 2; i + 9 < buf.length && buf[i] === 0xff;) {
    const t = buf[i + 1];
    if (t >= 0xc0 && t <= 0xcf && t !== 0xc4 && t !== 0xc8 && t !== 0xcc) {
      const h = buf.readUInt16BE(i + 5), w = buf.readUInt16BE(i + 7);
      if (w < 300 || h < 300 || w > 4096 || h > 4096) return null;
      const off = (r) => { const [a, b] = r.split(':'); return Math.abs(Math.log((w / h) / (a / b))); };
      return { buf, ratio: RATIOS.reduce((x, y) => (off(y) < off(x) ? y : x)) };
    }
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

const day = () => new Date().toISOString().slice(0, 10);
let usage = { day: day(), total: 0 };
const inflight = new Map();
const running = new Map(); // Besucher → gerade laufende Bilder

function mimeOf(b) { return b[0] === 0x89 ? 'image/png' : b[0] === 0x52 ? 'image/webp' : 'image/jpeg'; }

// Railway hängt die echte Besucher-IP hinten an x-forwarded-for an.
const ipOf = (req) => String(req.headers['x-real-ip'] || String(req.headers['x-forwarded-for'] || '').split(',').pop() || req.socket.remoteAddress).trim();
function take(ip) {
  if (usage.day !== day()) usage = { day: day(), total: 0 };
  if ((running.get(ip) || 0) >= MAX_PARALLEL) return 'busy';
  if (DAILY_LIMIT > 0 && usage.total >= DAILY_LIMIT) return 'daily_limit';
  usage.total++;
  running.set(ip, (running.get(ip) || 0) + 1);
  return null;
}
const done = (ip) => { const n = (running.get(ip) || 1) - 1; if (n > 0) running.set(ip, n); else running.delete(ip); };

// Angaben zum Bild für die Galerie, nichts über den Besucher. Die Galerie übersetzt die IDs.
const infoOf = (c) => ({ form: c.shape, laenge: c.length, breite: c.shape === 'round' ? null : c.width, farbe: COLORS[c.color].name, kante: c.edge, gestell: LEGS[c.leg].name, stil: c.style });

module.exports = function mountInterior(app) {
  archiv.mount(app, mimeOf);
  archiv.onDelete((id) => unlink(path.join(CACHE_DIR, `${id}.img`)).catch(() => {}));
  const live = () => !!process.env.GEMINI_API_KEY;

  app.get('/api/interior/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ live: live(), model: MODEL, denken: THINKING, ...limit.state(limit.keys(req, ipOf(req))) });
  });

  app.get('/api/interior/image/:name', async (req, res) => {
    const m = /^(demo-)?([a-z0-9-]+)\.jpg$/.exec(req.params.name);
    if (!m) return res.status(400).end();
    const file = m[1]
      ? path.join(__dirname, 'demo', `${m[2]}.jpg`)
      : path.join(CACHE_DIR, `${m[2]}.img`);
    try {
      const data = await readFile(file).catch((e) => { const f = !m[1] && archiv.lookup(m[2]); if (f) return readFile(f); throw e; });
      res.setHeader('Content-Type', mimeOf(data));
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.send(data);
    } catch { res.status(404).end(); }
  });

  app.post('/api/interior', express.json({ limit: '6mb' }), async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const c = parseConfig(req.body && req.body.config);
    if (!c) return res.status(400).json({ error: 'unsupported' });

    const hasRoom = typeof req.body.room === 'string' && req.body.room.length > 0;
    const room = hasRoom ? parseRoom(req.body.room) : null;
    if (hasRoom && !room) return res.status(400).json({ error: 'room' });

    if (!live()) {
      if (room) return res.status(503).json({ error: 'no_key' });
      const d = BEISPIELE.find((x) => x.shape === c.shape && x.leg === c.leg && x.color === c.color);
      if (d) return res.json({ url: `/api/interior/image/demo-${d.file}`, demo: true });
      return res.status(503).json({ error: 'no_key' });
    }

    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String((req.body && req.body.snapshot) || ''));
    const snapshot = m ? Buffer.from(m[1], 'base64') : null;
    if (!snapshot || snapshot.length < 2000 || snapshot[0] !== 0xff) return res.status(400).json({ error: 'snapshot' });

    // Tageslimit: hier reservieren, bei jeder erfolglosen Antwort zurückgeben.
    const key = limit.keys(req, ipOf(req)), voll = limit.reserve(key);
    if (voll) return res.status(429).json(voll);
    const json = res.json.bind(res);
    res.json = (o) => { if (res.statusCode !== 200) limit.release(key); return json(res.statusCode === 200 ? { ...o, ...limit.state(key) } : o); };

    // Eigener Raum: Ergebnis geht direkt zurück, ohne öffentliche URL. Solche Bilder werden nie gespeichert (so steht es auch in der Datenschutzerklärung).
    if (room) {
      const who = ipOf(req), full = take(who), t0 = Date.now();
      if (full) return res.status(429).json({ error: full });
      try {
        const buf = await callModel(c, snapshot, room);
        console.log(`[interior] ok ${Date.now() - t0} ms, eigener Raum ${room.ratio}, ${c.shape}/${c.leg}/${c.color}, heute ${usage.total}`);
        return res.json({ url: `data:${mimeOf(buf)};base64,${buf.toString('base64')}` });
      } catch (e) {
        console.error('[interior] Fehler (eigener Raum):', e.message);
        return res.status(502).json({ error: 'failed' });
      } finally { done(who); }
    }

    // "variant" 0-4 (so viele wie das Tageslimit, damit sich kein Bild wiederholt): "Neues Bild" liefert ein anderes Ergebnis, bleibt aber cachebar.
    const variant = Math.min(4, Math.max(0, num(req.body.variant, 0)));
    const id = createHash('sha256').update(JSON.stringify([PROMPT_VERSION, MODEL, THINKING, variant, c])).digest('hex').slice(0, 32);
    const file = path.join(CACHE_DIR, `${id}.img`);
    const url = `/api/interior/image/${id}.jpg`;
    if (existsSync(file) || archiv.lookup(id)) return res.json({ url, cached: true });

    let job = inflight.get(id), ip = null; // ip nur gesetzt, wenn dieser Aufruf den Auftrag startet
    if (!job) {
      ip = ipOf(req);
      const full = take(ip);
      if (full) return res.status(429).json({ error: full });
      const t0 = Date.now();
      job = (async () => {
        const buf = await callModel(c, snapshot);
        await mkdir(CACHE_DIR, { recursive: true });
        await writeFile(file, buf);
        await archiv.save(buf, { ...infoOf(c), bild: id });
        console.log(`[interior] ok ${Date.now() - t0} ms, ${c.shape}/${c.leg}/${c.color}, heute ${usage.total}`);
      })().finally(() => { inflight.delete(id); done(ip); });
      inflight.set(id, job);
    }
    try { await job; return res.json({ url }); }
    catch (e) {
      console.error('[interior] Fehler:', e.message);
      return res.status(502).json({ error: 'failed' });
    }
  });

  app.use('/api/interior', (err, req, res, next) => res.status(err.status || 500).json({ error: 'bad_request' }));
};
module.exports._test = { parseConfig, buildPrompt, findImage, parseRoom, LEGS, COLORS };
