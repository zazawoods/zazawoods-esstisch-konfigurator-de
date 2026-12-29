// ─── Interieur-Ansicht (KI-Bild des konfigurierten Tisches) ─────────────────
// Macht aus der gewählten Konfiguration ein realistisches Wohnraumfoto.
// Der Prompt entsteht komplett hier auf dem Server aus festen Listen; aus dem
// Browser kommen nur IDs, der 3D-Schnappschuss und optional ein Foto des eigenen
// Raums, nie freier Text. Raumfotos und ihre Ergebnisse werden nie gespeichert.
// Fertige Bilder in einem Wohnstil sammelt archiv.js für die interne Galerie.
//
// Railway-Variablen:
//   GEMINI_API_KEY        Pflicht. Ohne Schlüssel bleibt der Button im Shop ausgeblendet.
//   INTERIOR_MODEL        Standard gemini-nano-banana-3
//   INTERIOR_DAILY_LIMIT  Erstellungen pro Tag insgesamt, schützt das Guthaben (Standard 80, 0 = kein Limit)
//   INTERIOR_THINKING     minimal | medium | high (Standard minimal: deutlich schneller)
//   Limit pro Gerät und Anschluss: siehe limit.js. Jede Anfrage liefert BILDER = 2 Bilder.
// Schutz vor Bots: höchstens MAX_PARALLEL Bilder gleichzeitig pro Besucher.
const express = require('express');
const { createHash } = require('crypto');
const { existsSync, readFileSync } = require('fs');
const { readFile, writeFile, mkdir, unlink } = require('fs/promises');
const path = require('path');
const archiv = require('./archiv');
const limit = require('./limit');
const gesund = require('./gesund');
const BEINE = require('./beine');
const { stempeln } = require('./wasserzeichen');

const ROOT = path.join(__dirname, '..');
const CACHE_DIR = '/tmp/interior';
const API_URL = process.env.INTERIOR_API_URL || 'https://generativelanguage.googleapis.com/v1beta/interactions';
const MODEL = process.env.INTERIOR_MODEL || 'gemini-nano-banana-3';
const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? parseInt(v, 10) : d);
const THINKING = ['minimal', 'medium', 'high'].includes(process.env.INTERIOR_THINKING) ? process.env.INTERIOR_THINKING : 'minimal';
const DAILY_LIMIT = num(process.env.INTERIOR_DAILY_LIMIT, 80);
const MAX_PARALLEL = 3; // Anfragen je Besucher gleichzeitig
const BILDER = 2; // Bilder pro Anfrage: gleicher Tisch, zwei Blickwinkel
const PROMPT_VERSION = 11; // erhöhen, wenn der Prompt geändert wird (leert den Bild-Cache)

const slug = (s) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const SHAPES = {
  'rectangle': 'Rechteck: rectangle with four straight sides',
  'oval': 'Oval: ellipse (true oval)',
  'danish-oval': 'Halboval: soft barrel shape: long sides bow outwards in a gentle arc, the two ends are short and nearly straight, corners are rounded',
  'round': 'Rund: perfect circle',
  'organic': 'Organisch: asymmetric organic pebble shape: one end is clearly broader and rounder, the other end tapers, one long side bulges more than the other, there are no straight sides and no corners',
  'bootsform': 'Bootsform (boat shape): almost a rectangle, but the sides bow gently outwards. The four corners are clear and distinct, it is not an oval',
  'halfrond': 'Halbrund: stadium shape: two straight parallel long sides and full semicircular ends'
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

// Farbton je Öl in Worten und als Bereich (Schatten bis Licht), gemessen an Musterbild und
// 3D-Ansicht. Ohne diese Angabe werden sehr dunkle Töne gern zu hell und helle zu gelb.
const TON = {
  natural: ['light natural beige oak, neither yellow nor brown', '#b59373', '#d3ba9a'],
  cocoa: ['warm, slightly reddish mid-brown oak', '#694a35', '#8b6347'],
  'deep-black': ['completely black stained oak, the grain only faintly visible, no brown at all', '#131313', '#252422'],
  mist: ['light beige oak with a soft greyish touch', '#af8d66', '#d0b58e'],
  vanilla: ['light, softly yellowish oak', '#b29167', '#d2b990'],
  pure: ['light golden honey oak', '#a98857', '#ccaf7c'],
  macchiato: ['light beige oak with a milky coffee tone', '#b79870', '#d5bd99'],
  charcoal: ['very dark grey-brown, almost black oak, the grain still visible', '#413931', '#544b3f'],
  smoke: ['pale oak with a soft peach-beige tone', '#c79e7a', '#dfc7a9'],
  'shell-grey': ['muted greyish medium-brown oak', '#6a543d', '#8c6e50'],
  walnut: ['golden medium-brown oak (this is an oil tone on oak, not walnut wood)', '#91734c', '#b89667'],
  chocolate: ['dark chocolate-brown oak', '#63483a', '#835f4c'],
  white5: ['very light, slightly whitened oak', '#c09e78', '#d9c3a3'],
  yakisugi: ['deep black charred oak with a clearly visible, coarse burnt grain, no brown at all', '#191919', '#201f1d']
};
// Eiche in B/C-Qualität, wie auf den Produktfotos im Shop: lebhaft, mit Ästen, aber nicht grob rustikal.
const HOLZ_BASIS = 'WOOD GRADE: real solid oak in B/C quality, exactly the surface of image 3. The 3D views in image 1 are simplified and show no knots, the finished table has them. Planks of 15 cm width run along the whole length and are glued seamlessly. Lively natural grain with cathedral patterns that differs from plank to plank.';
const HOLZ = `${HOLZ_BASIS} KNOTS ARE MANDATORY: about 10 to 15 natural oak knots of 2 to 5 cm, irregularly scattered, the grain swirls around them. The small holes and star-shaped cracks inside the knots are closed with BLACK FILLER, flush with the surface: small irregular pure black spots and short black cracks. In addition 3 to 5 thin black filled cracks, 10 to 40 cm long, run along the grain. No open holes, no brown filler. It must not look like clean, knot-free veneer or laminate, and not like rough old rustic wood either: the surface is flat, sanded and oiled. The knots do not change the colour of the wood.`;
const HOLZ_SCHWARZ = `${HOLZ_BASIS} Because the wood is black, grain and some knots show only as a fine relief in black, never in brown.`;
const SCHWARZ = ['deep-black', 'yakisugi'];
const farbe = (id) => TON[id] ? `${TON[id][0]}; about ${TON[id][1]} in the shade to ${TON[id][2]} in daylight` : 'as in image 3';

const BEISPIELE = [
  { shape: 'halfrond', leg: 'ovale-holzsaeule-aus-staebchenholz-eiche', color: 'natural', file: 'ovale-saeule.jpg' },
  { shape: 'rectangle', leg: 'butterfly-tischbeine-aus-eichenholz-satz-a', color: 'chocolate', file: 'butterfly.jpg' },
  { shape: 'rectangle', leg: 'thorn-tischgestelle-satz', color: 'pure', file: 'thorn.jpg' }
];

function parseConfig(b) {
  if (!b || typeof b !== 'object') return null;
  const has = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
  const name = slug(String(b.leg || '').slice(0, 120));
  const leg = has(LEGS, name) ? name : name.replace(/-a$/, ''); // im NL-Shop heißen manche Gestelle „… (A)“
  const L = Math.round(Number(b.length)), W = Math.round(Number(b.width)), T = Number(b.thickness);
  if (!has(SHAPES, b.shape) || !has(COLORS, b.color) || !has(EDGES, b.edge) || !has(STYLES, b.style) || !has(LEGS, leg)) return null;
  if (!(L >= 80 && L <= 500) || !(W >= 60 && W <= 250) || !(T >= 1 && T <= 12)) return null;
  const powder = has(POWDER, b.powder) ? b.powder : 'black';
  return { shape: b.shape, color: b.color, edge: b.edge, style: b.style, leg, length: L, width: W, thickness: T,
    powder: LEGS[leg].wood ? null : powder };
}

function buildPrompt(c, room, nr = 0) {
  const leg = LEGS[c.leg], round = c.shape === 'round';
  const position = {
    c: 'The base is exactly ONE single piece standing in the centre under the tabletop. Never split it into two bases and never add extra legs.',
    p: 'The base is a PAIR: exactly two identical bases, one near each short end, with open space between them.',
    s: round ? 'The base is a set of exactly THREE separate round columns arranged in a triangle, as in the round-table views of image 2.'
      : 'The base is a set of exactly FOUR separate round columns, one near each corner of the tabletop, as in the long-table views of image 2.'
  }[leg.kind];
  const colour = leg.wood
    ? `The base is solid oak in exactly the same oil finish and colour as the tabletop (${farbe(c.color)}), even though image 2 shows another oak tone. Tabletop and base must look like one piece of furniture. No black or metal parts are visible.`
    : `The base is powder-coated steel in ${POWDER[c.powder]}. Change only its colour, never its shape.`;
  // Stuhlzahl wie im echten Leben: etwa 70 cm Platz pro Person.
  const n = round ? Math.min(8, Math.max(3, Math.round(c.length / 27))) : Math.min(5, Math.max(2, Math.floor((c.length - 20) / 70)));
  const chairs = round
    ? `Exactly ${n} identical chairs stand evenly spaced around the table, all facing its centre.`
    : `Exactly ${2 * n} identical chairs: one row of ${n} on the front long side and one row of ${n} on the back long side, equal gaps, all facing the table. Both short ends stay free, no extra chair anywhere. COUNT CHECK: ${n} chairs in front with their backs to the camera, ${n} chairs behind the table, ${2 * n} in total.`;
  const ton = TON[c.color] ? TON[c.color][0] : '', name = COLORS[c.color].name, schwarz = SCHWARZ.includes(c.color);
  return [
    room ? `Edit the photo of the customer\'s real room (image 4): place the dining table described below into it, photorealistically.${nr % 2 ? ' Replace the old chairs by new light beige upholstered chairs.' : ''}`
      : 'Create ONE photorealistic interior photo of the dining table described below in a real, lived-in home.',
    schwarz ? `THE TABLE IS BLACK. The whole tabletop${leg.wood ? ' and the wooden base are' : ' is'} ${ton}. A brown, grey-brown or natural wood tabletop is wrong.`
      : `The customer chose the wood colour "${name}": ${ton}.`,
    schwarz ? '' : 'THE TABLETOP SHOWS KNOTS WITH BLACK FILLER: 10 to 15 clearly visible oak knots spread over the whole visible surface, their holes and cracks filled with black filler flush with the surface, plus a few thin black filled cracks along the grain, exactly like in image 3. A tabletop without visible black-filled knots is wrong.',
    '',
    // Feste Regeln der Firma, aus dem Google-Flow-Projekt übernommen. Gelten für jedes Bild gleich.
    'FIXED RULES OF THE MANUFACTURER (they apply to every photo, without exception)',
    `1. This table: shape ${SHAPES[c.shape].split(':')[0]}, colour "${name}", base "${leg.name}". Every base has a fixed name and a fixed design. Take the design only from image 2.`,
    '2. Never change the shape, number, thickness, angle or proportions of the legs and never invent a new base.',
    leg.wood ? '3. A wooden base always has exactly the colour of the tabletop: same oak, same oil. Never black, white or metal.' : '3. A metal base may differ from image 2 only in its colour, never in its shape.',
    leg.kind === 'c' ? '4. ONE base in the centre stays ONE base. Never turn it into two.' : leg.kind === 'p' ? '4. TWO identical bases, one near each end. Chairs stand only along the long sides, never at the short ends.' : '4. The number of columns is fixed, see BASE.',
    '5. Nothing lies or stands on the tabletop.',
    ...(schwarz ? [] : ['5a. EVERY tabletop shows the B/C oak of image 3: many clearly visible dark knots with pure black filler, 2 to 5 cm large, and a few black filled cracks. They are visible at first glance, also on dark brown wood. A clean tabletop without knots is a wrong picture.']),
    '6. The lower part of the table is well visible, the chairs do not hide the base. All chairs in the photo are the same model in the same colour.',
    '',
    'REFERENCE IMAGES',
    'Image 1: two 3D views of the exact table. Upper half: three-quarter view. Lower half: view from straight above. The view from above defines the outline of the tabletop: copy its curves, asymmetry, corner radii and length-to-width ratio exactly, seen in perspective. The upper half shows proportions and the position of the base.',
    'Image 2: several views of the real base. Use it as the only source for the design of the base. If images 1 and 2 differ in the details of the base, image 2 wins. Some views show the base under a sample table: ignore the colour, shape and size of those sample tabletops completely.',
    `Image 3: sample of the real surface "${name}" of this table: colour, planks, grain and knots. The tabletop must look like this surface.`,
    ...(room ? ['Image 4: the customer\'s room. This is the photo to edit.'] : []),
    '',
    'TABLETOP',
    `Shape: ${SHAPES[c.shape]}. The outline in the lower half of image 1 is binding.`,
    round ? `Diameter ${c.length} cm, ${c.thickness} cm thick, total height 76 cm.` : `Size ${c.length} x ${c.width} cm, ${c.thickness} cm thick, total height 76 cm.`,
    `Edge: ${EDGES[c.edge]}.`,
    `Solid oak, completely coloured with the matt oil "${name}". Its colour is given only by image 3 and image 1.`,
    `COLOUR OF THE WOOD (as important as the base): ${farbe(c.color)}. Keep exactly this tone. The light of the room, a warm evening mood, the floor and the chairs must not shift it. Floor and other furniture have a clearly different tone than the table.`,
    schwarz ? HOLZ_SCHWARZ : HOLZ,
    '',
    `BASE (highest priority): ${leg.name}`,
    BEINE[c.leg] || '',
    `${position} Keep the number of legs, angles, thickness and proportions of image 2. Do not redesign, simplify or replace it.`,
    colour,
    '',
    'SCENE',
    ...(room ? [
      ...(nr % 2 ? [
        'Keep the room of image 4 exactly as it is: same camera position, framing, walls, windows, doors, floor, decoration and light. Do not redecorate, tidy up or enlarge the room.',
        `REMOVE the old dining table AND ALL old dining chairs from the photo. Put the new table there and furnish it with NEW chairs: ${chairs} All new chairs are light beige upholstered chairs with slim black legs. None of the old chairs may be left. If the room has no dining table yet, put the table on the free floor where a dining table makes sense.`
      ] : [
        'Keep the room of image 4 exactly as it is: same camera position, framing, walls, windows, doors, floor, furniture, decoration and light. Do not redecorate, tidy up or enlarge the room.',
        'If the room already has a dining table, replace that table with the new one and keep its chairs. Otherwise put the table on the free floor where a dining table makes sense and add no chairs.',
      ]),
      'Take only the design of the table from images 1 and 2, not their viewing angle: turn the table so that its perspective matches the room.',
      'Use doors, windows and furniture to judge the scale, so that the table has its true size. Add natural contact shadows and reflections that match the light in the room.',
      'The whole table is visible and its base is not hidden.'
    ] : [
      `Setting: ${STYLES[c.style]}. Landscape photo taken from a raised position, ${nr % 2 ? 'three-quarter view from the right corner of the table' : 'three-quarter view from the left corner of the table'}. The whole table is in the frame.`,
      `${chairs} Simple modern upholstered chairs of a neutral, generic design in a colour that differs from the table, real legs on the floor, seat height 46 cm, pushed slightly under the table, none cuts into the table. The base stays clearly visible between them.`,
      'CAMERA HEIGHT (important): the camera is about 2.1 m high, clearly above the table, and looks down at it at about 30 degrees. The upper side of the tabletop is widely visible: its full outline, planks, grain and knots are the main subject, its visible surface is at least a third as high as it is wide. Never photograph the table from table height or from below. The base is still visible below the front edge.',
      '35 mm lens, no tilted horizon, true proportions, the table sharp and well lit.'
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

const verbrauch = []; // letzte Token-Angaben von Google, zur Kostenkontrolle
// Hauptschalter der Firma für den Knopf in den beiden Shops. Störungen regelt gesund.js von selbst.
const AN = { de: process.env.INTERIOR_DE !== '0', nl: process.env.INTERIOR_NL === '1' };

async function callModel(c, snapshot, room, nr) {
  const [legImg, colImg] = await Promise.all([readFile(path.join(__dirname, 'legs', `${c.leg}.jpg`)), readFile(COLORS[c.color].file)]);
  const img = (buf) => ({ type: 'image', mime_type: 'image/jpeg', data: buf.toString('base64') });
  const body = JSON.stringify({
    model: MODEL,
    input: [{ type: 'text', text: buildPrompt(c, !!room, nr) }, img(snapshot), img(legImg), img(colImg), ...(room ? [img(room.buf)] : [])],
    generation_config: { thinking_level: THINKING },
    response_format: { type: 'image', aspect_ratio: room ? room.ratio : '16:9', image_size: '1K' }
  });
  let last = 'unbekannt', code = 0;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const t1 = Date.now();
    try {
      const r = await fetch(API_URL, {
        method: 'POST', body, signal: AbortSignal.timeout(90000),
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY }
      });
      const text = await r.text();
      console.log(`[interior] API ${Date.now() - t1} ms, ${THINKING}, Versuch ${attempt}, HTTP ${r.status}`);
      if (r.ok) try { const u = JSON.parse(text).usage; gesund.buche(u); verbrauch.push(u); if (verbrauch.length > 50) verbrauch.shift(); console.log('[interior] Verbrauch', JSON.stringify(u)); } catch { /* nur Protokoll */ }
      if (r.ok) {
        const hit = findImage(JSON.parse(text));
        if (hit) { gesund.gut(); return await stempeln(Buffer.from(hit.data, 'base64')); }
        last = 'Antwort ohne Bild';
      } else {
        last = `HTTP ${r.status} ${text.slice(0, 300)}`;
        code = r.status;
        if (r.status < 500 && r.status !== 429) break; // falscher Key/Anfrage: kein zweiter Versuch
      }
    } catch (e) { last = e.name === 'TimeoutError' ? 'Zeitüberschreitung' : e.message; }
    if (attempt === 1) await new Promise((r) => setTimeout(r, 1500));
  }
  gesund.schlecht(code, last, !!room);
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
const tagVoll = () => DAILY_LIMIT > 0 && usage.day === day() && usage.total >= DAILY_LIMIT;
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
// Die gewünschten Bilder gleichzeitig. Misslingt nur eines, bekommt der Kunde das andere.
async function beide(f, welche) {
  const erg = await Promise.allSettled(welche.map(async (i) => f(i)));
  const gut = erg.filter((x) => x.status === 'fulfilled').map((x) => x.value);
  if (!gut.length) throw erg[0].reason;
  if (gut.length < welche.length) console.warn('[interior] nur ein Bild:', erg.find((x) => x.status === 'rejected').reason.message);
  return gut;
}

const infoOf = (c) => ({ form: c.shape, laenge: c.length, breite: c.shape === 'round' ? null : c.width, farbe: COLORS[c.color].name, kante: c.edge, gestell: LEGS[c.leg].name, stil: c.style });

module.exports = function mountInterior(app) {
  archiv.mount(app, mimeOf);
  archiv.onDelete((id) => unlink(path.join(CACHE_DIR, `${id}.img`)).catch(() => {}));
  const live = () => !!process.env.GEMINI_API_KEY;
  require('./studio')(app, findImage, verbrauch, gesund);

  // Warum ist der Knopf weg? null = er ist da.
  const warum = (shop) => !AN[shop] ? 'aus' : !live() ? 'schluessel' : gesund.stand().grund || (tagVoll() ? 'tageslimit' : null);
  app.get('/api/interior/zustand', (req, res) => { // für den Production Tracker, keine Kundendaten
    res.setHeader('Cache-Control', 'no-store');
    const g = gesund.stand(), z = (s) => ({ an: !warum(s), grund: warum(s) });
    res.json({ de: z('de'), nl: z('nl'), seit: g.seit, kosten: g.kosten, bilder: g.bilder, heute: usage.day === day() ? usage.total : 0, tageslimit: DAILY_LIMIT, zeit: new Date().toISOString() });
  });

  app.get('/api/interior/status', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ live: !warum(req.query.shop === 'nl' ? 'nl' : 'de'), model: MODEL, denken: THINKING, bilder: BILDER, ...limit.state(limit.keys(req, ipOf(req))) });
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
      if (d) return res.json({ url: `/api/interior/image/demo-${d.file}`, urls: [`/api/interior/image/demo-${d.file}`], demo: true });
      return res.status(503).json({ error: 'no_key' });
    }

    const m = /^data:image\/jpeg;base64,([A-Za-z0-9+/=]+)$/.exec(String((req.body && req.body.snapshot) || ''));
    const snapshot = m ? Buffer.from(m[1], 'base64') : null;
    if (!snapshot || snapshot.length < 2000 || snapshot[0] !== 0xff) return res.status(400).json({ error: 'snapshot' });

    // Tageslimit: hier reservieren, bei jeder erfolglosen Antwort zurückgeben.
    // Spart Geld: Das Fenster holt erst Bild 0. Bild 1 (zweite Ansicht) entsteht nur, wenn der Kunde es
    // öffnet, und zählt nicht extra. Ohne "bild" kommen beide auf einmal.
    const welche = req.body.bild === 0 ? [0] : req.body.bild === 1 ? [1] : [0, 1];
    const key = limit.keys(req, ipOf(req)), gratis = req.body.bild === 1 && limit.zweites(key);
    const voll = gratis ? null : limit.reserve(key);
    if (voll) return res.status(429).json(voll);
    const json = res.json.bind(res);
    res.json = (o) => { if (res.statusCode !== 200) (gratis ? limit.zweitesZurueck : limit.release)(key); return json(res.statusCode === 200 ? { ...o, ...limit.state(key) } : o); };

    // Eigener Raum: Ergebnis geht direkt zurück, ohne öffentliche URL. Solche Bilder werden nie gespeichert (so steht es auch in der Datenschutzerklärung).
    if (room) {
      const who = ipOf(req), full = take(who), t0 = Date.now();
      if (full) return res.status(429).json({ error: full });
      try {
        const bufs = await beide((i) => callModel(c, snapshot, room, i), welche);
        console.log(`[interior] ok ${Date.now() - t0} ms, eigener Raum ${room.ratio}, ${bufs.length} Bilder, ${c.shape}/${c.leg}/${c.color}, heute ${usage.total}`);
        const urls = bufs.map((b) => `data:${mimeOf(b)};base64,${b.toString('base64')}`);
        return res.json({ url: urls[0], urls });
      } catch (e) {
        console.error('[interior] Fehler (eigener Raum):', e.message);
        return res.status(502).json({ error: 'failed' });
      } finally { done(who); }
    }

    // "variant" zählt die Anfragen zum selben Tisch und Stil. Jede hat BILDER eigene Bilder, die cachebar bleiben.
    const runde = Math.min(9, Math.max(0, num(req.body.variant, 0)));
    const ids = welche.map((i) => createHash('sha256').update(JSON.stringify([PROMPT_VERSION, MODEL, THINKING, runde * BILDER + i, c])).digest('hex').slice(0, 32));
    const url = (id) => `/api/interior/image/${id}.jpg`;
    const fertig = (id) => existsSync(path.join(CACHE_DIR, `${id}.img`)) || archiv.lookup(id);
    if (ids.every(fertig)) return res.json({ url: url(ids[0]), urls: ids.map(url), cached: true });

    let who = null; // nur gesetzt, wenn dieser Aufruf selbst Bilder erstellt
    if (ids.some((id) => !fertig(id) && !inflight.has(id))) {
      const full = take(ipOf(req));
      if (full) return res.status(429).json({ error: full });
      who = ipOf(req);
    }
    const eines = (id, i) => {
      if (fertig(id)) return id;
      if (!inflight.has(id)) {
        const t0 = Date.now();
        inflight.set(id, (async () => {
          const buf = await callModel(c, snapshot, null, i);
          await mkdir(CACHE_DIR, { recursive: true });
          await writeFile(path.join(CACHE_DIR, `${id}.img`), buf);
          await archiv.save(buf, { ...infoOf(c), bild: id });
          console.log(`[interior] ok ${Date.now() - t0} ms, ${c.shape}/${c.leg}/${c.color}, heute ${usage.total}`);
          return id;
        })().finally(() => inflight.delete(id)));
      }
      return inflight.get(id);
    };
    try {
      const da = await beide((i) => eines(ids[welche.indexOf(i)], i), welche);
      return res.json({ url: url(da[0]), urls: da.map(url) });
    } catch (e) {
      console.error('[interior] Fehler:', e.message);
      return res.status(502).json({ error: 'failed' });
    } finally { if (who) done(who); }
  });

  app.use('/api/interior', (err, req, res, next) => res.status(err.status || 500).json({ error: 'bad_request' }));
};
module.exports._test = { parseConfig, buildPrompt, findImage, parseRoom, LEGS, COLORS };
