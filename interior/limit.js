// ─── Tageslimit für Interieur-Bilder ────────────────────────────────────────
// Höchstens DEVICE_LIMIT erfolgreiche Anfragen pro Gerät (jede liefert 2 Bilder). Die 24 Stunden
// beginnen mit der ersten. Fehlversuche zählen nicht. Das Gerät erkennt eine Zufallsnummer aus dem
// Browser; ohne sie zählen Anschluss + Browserkennung. Gegen gelöschte Browserdaten gibt
// es zusätzlich IP_LIMIT pro Internetanschluss (nur im Arbeitsspeicher, nie auf Platte).
//   INTERIOR_DEVICE_LIMIT (Standard 3, 0 = aus), INTERIOR_IP_LIMIT (Standard 15, 0 = aus)
const { createHash, randomBytes } = require('crypto');
const { readFileSync, writeFileSync, renameSync } = require('fs');
const path = require('path');

const num = (v, d) => (Number.isFinite(parseInt(v, 10)) ? Math.max(0, parseInt(v, 10)) : d);
const DEVICE_LIMIT = num(process.env.INTERIOR_DEVICE_LIMIT, 3);
const IP_LIMIT = num(process.env.INTERIOR_IP_LIMIT, 15);
const DAY = 24 * 3600e3;
const BASE = process.env.INTERIOR_ARCHIVE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const FILE = BASE ? path.join(BASE, '.interieur-limit.json') : '';
const salt = randomBytes(16).toString('hex');
const devices = new Map(), ips = new Map(); // Schlüssel → { n, since }

try { // Stand nach einem Neustart weiterführen
  for (const [k, v] of Object.entries(FILE ? JSON.parse(readFileSync(FILE, 'utf8')) : {})) if (v && v.n > 0 && Date.now() - v.since < DAY) devices.set(k, { n: v.n, since: v.since });
} catch { /* noch keine Datei */ }
let timer = null;
function persist() {
  if (!FILE || timer) return;
  timer = setTimeout(() => {
    timer = null;
    try { writeFileSync(`${FILE}.tmp`, JSON.stringify(Object.fromEntries([...devices].filter(([k]) => k[0] === 'g')))); renameSync(`${FILE}.tmp`, FILE); }
    catch (e) { console.warn('[limit] nicht gespeichert:', e.message); }
  }, 500);
}
const h = (s) => createHash('sha256').update(s).digest('hex').slice(0, 24);
const live = (map, k) => { const e = map.get(k); if (e && Date.now() - e.since >= DAY) { map.delete(k); return null; } return e || null; };
function keys(req, ip) {
  const id = String(req.headers['x-zw-geraet'] || '');
  return { d: /^[a-f0-9]{32}$/.test(id) ? 'g' + h(id) : 'o' + h(`${salt}|${ip}|${req.headers['user-agent'] || ''}`), i: h(`${salt}|${ip}`) };
}
function state(k) {
  const e = live(devices, k.d);
  return { limit: DEVICE_LIMIT, rest: DEVICE_LIMIT ? Math.max(0, DEVICE_LIMIT - (e ? e.n : 0)) : null, reset: e ? e.since + DAY : null };
}
// Bild sofort reservieren, damit auch gleichzeitige Anfragen mitzählen. null = erlaubt.
function reserve(k) {
  const d = live(devices, k.d), i = live(ips, k.i);
  if (DEVICE_LIMIT && d && d.n >= DEVICE_LIMIT) return { error: 'limit', ...state(k) };
  if (IP_LIMIT && i && i.n >= IP_LIMIT) return { error: 'limit', ...state(k), rest: 0, reset: i.since + DAY, anschluss: true };
  for (const [map, key, e] of [[devices, k.d, d], [ips, k.i, i]]) { if (e) e.n++; else map.set(key, { n: 1, since: Date.now() }); }
  if (devices.size > 20000 || ips.size > 20000) for (const map of [devices, ips]) for (const key of map.keys()) live(map, key);
  persist();
  return null;
}
function release(k) { // misslungen: zurückgeben
  for (const [map, key] of [[devices, k.d], [ips, k.i]]) { const e = map.get(key); if (e && --e.n <= 0) map.delete(key); }
  persist();
}
// Zweite Ansicht zu einer bezahlten Anfrage: höchstens eine je Anfrage, zählt nicht extra.
function zweites(k) { const e = live(devices, k.d); if (!e || (e.z || 0) >= e.n) return false; e.z = (e.z || 0) + 1; return true; }
function zweitesZurueck(k) { const e = devices.get(k.d); if (e && e.z) e.z--; }
module.exports = { keys, state, reserve, release, zweites, zweitesZurueck };
