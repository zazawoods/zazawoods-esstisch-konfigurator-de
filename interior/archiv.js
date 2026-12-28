// ─── Bildarchiv der Interieur-Ansicht + interne Galerie ─────────────────────
// Speichert fertige KI-Bilder in einem Wohnstil dauerhaft auf dem Railway-Volume.
// Sie enthalten nichts vom Kunden. Bilder mit dem eigenen Raum eines Kunden,
// Raumfotos und IP-Adressen werden nie gespeichert.
//
// Zugang (Entscheidung des Eigentümers 28.12.2026): kein Login, sondern ein geheimer Link
// /fotos/<40 zufällige Zeichen>/. Wer ihn hat, darf alles ansehen, laden und löschen.
// Der Link entsteht beim ersten Start und liegt nur auf dem Volume (.fotos-link), nie im
// Code oder Protokoll. Neuer Link: Datei löschen und Dienst neu starten.
// Ohne Volume wird nichts archiviert und die Galerie bleibt zu.
const express = require('express');
const { createHash, randomBytes, timingSafeEqual } = require('crypto');
const { readFileSync, writeFileSync, mkdirSync } = require('fs');
const { readdir, readFile, writeFile, mkdir, rename, unlink, stat, statfs } = require('fs/promises');
const path = require('path');
const { sendZip } = require('./zip');

const BASE = process.env.INTERIOR_ARCHIVE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const DIR = BASE ? path.join(BASE, 'interieur-bilder') : '';
const MAX_ZIP = 3.9e9; // darüber bräuchte es ZIP64
const EXT = { 'image/png': 'png', 'image/webp': 'webp' };
const NAME = /^\d{8}-\d{6}-[a-f0-9]{8}$/;

// 200 Bit Zufall: nicht zu erraten, auch nicht durch automatisches Ausprobieren.
function loadLink() {
  if (!BASE) return '';
  const f = path.join(BASE, '.fotos-link');
  try { const t = readFileSync(f, 'utf8').trim(); if (/^[a-z2-7]{40}$/.test(t)) return t; } catch { /* erster Start */ }
  const t = [...randomBytes(40)].map((b) => 'abcdefghijklmnopqrstuvwxyz234567'[b & 31]).join('');
  try { mkdirSync(BASE, { recursive: true }); writeFileSync(f, t, { mode: 0o600 }); return t; }
  catch (e) { console.error('[fotos] Link nicht gespeichert, Galerie bleibt zu:', e.message); return ''; }
}
const LINK = loadLink();
const digest = (x) => createHash('sha256').update(String(x)).digest();
const passt = (x) => !!LINK && timingSafeEqual(digest(x), digest(LINK));

// Bild-ID (Konfiguration + Stil + Variante) → Archivname: Hat schon jemand genau dieses Bild
// erstellt, kommt es sofort und kostenlos. In der Galerie gelöschte Bilder zeigt auch der
// Konfigurator nicht mehr.
const byId = new Map();
let onDelete = () => {};
(async () => {
  if (!DIR) return;
  for (const f of await readdir(DIR).catch(() => [])) {
    if (!f.endsWith('.json')) continue;
    try { const i = JSON.parse(await readFile(path.join(DIR, f), 'utf8')); if (i.bild && !byId.has(i.bild)) byId.set(i.bild, f.slice(0, -5)); } catch { /* unlesbar: überspringen */ }
  }
})();
const lookup = (id) => (byId.has(id) ? path.join(DIR, `${byId.get(id)}.img`) : null);

async function put(file, data) { // erst vollständig schreiben, dann umbenennen
  const tmp = `${file}.tmp`;
  await writeFile(tmp, data);
  await rename(tmp, file);
}

// Nie werfen: Ein Speicherfehler darf dem Kunden das Bild nicht verderben.
async function save(buf, info) {
  if (!DIR) { console.warn('[archiv] kein Volume, Bild nicht gespeichert'); return false; }
  try {
    await mkdir(DIR, { recursive: true });
    const now = new Date();
    const name = `${now.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}-${randomBytes(4).toString('hex')}`;
    await put(path.join(DIR, `${name}.img`), buf);
    await put(path.join(DIR, `${name}.json`), JSON.stringify({ at: now.toISOString(), stern: false, ...info }));
    if (info.bild) byId.set(info.bild, name);
    console.log(`[archiv] gespeichert ${name}, ${Math.round(buf.length / 1024)} KB`);
    return true;
  } catch (e) { console.error('[archiv] FEHLER beim Speichern:', e.message); return false; }
}

function mount(app, mimeOf) {
  const r = express.Router();
  r.use((req, res, next) => {
    if (req.headers['x-forwarded-proto'] === 'http') return res.redirect(301, `https://${req.headers.host}${req.originalUrl}`);
    res.removeHeader('Access-Control-Allow-Origin');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'unsafe-inline'; img-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'none'");
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
    res.setHeader('Cache-Control', 'no-store');
    next();
  });
  // Relative Adressen in der Seite brauchen den Schrägstrich am Ende.
  r.get('/', (req, res, next) => (req.originalUrl.split('?')[0].endsWith('/') ? next() : res.redirect(302, `${req.originalUrl.split('?')[0]}/`)));
  r.get('/', (req, res) => res.sendFile(path.join(__dirname, 'galerie.html'), { cacheControl: false }));
  r.get('/galerie.js', (req, res) => res.sendFile(path.join(__dirname, 'galerie.js'), { cacheControl: false }));
  r.get('/galerie-texte.js', (req, res) => res.sendFile(path.join(__dirname, 'galerie-texte.js'), { cacheControl: false }));
  r.get('/liste', async (req, res) => {
    if (!DIR) return res.json({ volume: false, bilder: [] });
    const all = await readdir(DIR).catch(() => []);
    const names = all.filter((f) => f.endsWith('.img')).map((f) => f.slice(0, -4)).filter((n) => NAME.test(n)).sort().reverse();
    const bilder = [];
    for (let i = 0; i < names.length; i += 50) {
      bilder.push(...await Promise.all(names.slice(i, i + 50).map(async (n) => {
        let info = {};
        try { info = JSON.parse(await readFile(path.join(DIR, `${n}.json`), 'utf8')); } catch { /* Bild ohne Angaben trotzdem zeigen */ }
        return { ...info, name: n };
      })));
    }
    const s = await statfs(DIR).catch(() => null);
    res.json({ volume: true, bilder, frei: s ? s.bavail * s.bsize : null });
  });
  r.param('name', (req, res, next, n) => (DIR && NAME.test(n) ? next() : res.status(404).end()));
  r.get('/bild/:name', async (req, res) => {
    try {
      const data = await readFile(path.join(DIR, `${req.params.name}.img`));
      const type = mimeOf(data);
      res.setHeader('Content-Type', type);
      res.setHeader('Cache-Control', 'private, max-age=86400');
      if (req.query.laden === '1') res.setHeader('Content-Disposition', `attachment; filename="zazawoods-${req.params.name}.${EXT[type] || 'jpg'}"`);
      res.send(data);
    } catch { res.status(404).end(); }
  });
  r.post('/zip', express.urlencoded({ extended: false, limit: '2mb', parameterLimit: 5 }), async (req, res) => {
    const names = [...new Set(String((req.body && req.body.namen) || '').split(','))].filter((n) => NAME.test(n));
    if (!DIR || !names.length) return res.status(400).type('text').send('No photos selected.');
    let sum = 0;
    for (const n of names) sum += (await stat(path.join(DIR, `${n}.img`)).catch(() => ({ size: 0 }))).size;
    if (sum > MAX_ZIP) return res.status(413).type('text').send('Too many photos for one archive (more than 3.9 GB). Please go back and choose a shorter period.');
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="zazawoods-fotos-${new Date().toISOString().slice(0, 10)}.zip"`);
    try {
      await sendZip(res, names.map((n) => {
        const f = { name: '', date: new Date(`${n.slice(0, 4)}-${n.slice(4, 6)}-${n.slice(6, 8)}T${n.slice(9, 11)}:${n.slice(11, 13)}:${n.slice(13, 15)}Z`),
          read: async () => { const d = await readFile(path.join(DIR, `${n}.img`)).catch(() => null); if (d) f.name = `zazawoods-${n}.${EXT[mimeOf(d)] || 'jpg'}`; return d; } };
        return f;
      }));
    } catch (e) { console.warn('[archiv] ZIP:', e.message); res.destroy(); }
  });
  r.post('/stern/:name', express.json({ limit: '1kb' }), async (req, res) => {
    const f = path.join(DIR, `${req.params.name}.json`);
    try {
      const info = JSON.parse(await readFile(f, 'utf8'));
      info.stern = !!(req.body && req.body.stern);
      await put(f, JSON.stringify(info));
      res.json({ ok: true });
    } catch { res.status(404).json({ error: 'missing' }); }
  });
  r.post('/loeschen/:name', express.json({ limit: '1kb' }), async (req, res) => {
    try {
      await unlink(path.join(DIR, `${req.params.name}.img`));
      for (const [id, n] of byId) if (n === req.params.name) { byId.delete(id); onDelete(id); }
      await unlink(path.join(DIR, `${req.params.name}.json`)).catch(() => {});
      res.json({ ok: true });
    } catch { res.status(404).json({ error: 'missing' }); }
  });
  // Falscher oder fehlender Link: gewöhnliche 404-Seite, kein Hinweis auf eine Galerie.
  app.use('/fotos/:link', (req, res, next) => (passt(req.params.link) ? r(req, res, next) : next()));
  console.log(`[archiv] ${DIR ? 'Speicherort ' + DIR : 'kein Volume'}, Galerie ${LINK ? 'bereit' : 'geschlossen'}`);
}

module.exports = { save, mount, lookup, onDelete: (f) => { onDelete = f; } };
