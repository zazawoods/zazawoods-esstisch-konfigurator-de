// ─── Bildarchiv der Interieur-Ansicht + interne Galerie unter /fotos ────────
// Speichert fertige KI-Bilder in einem Wohnstil dauerhaft auf dem Railway-Volume.
// Sie enthalten nichts vom Kunden. Bilder mit dem eigenen Raum eines Kunden,
// Raumfotos und IP-Adressen werden nie gespeichert.
//
// Railway: Volume am Service (RAILWAY_VOLUME_MOUNT_PATH setzt Railway selbst) und die
// Variablen FOTOS_PASSWORT_ADMIN (mind. 8 Zeichen) und FOTOS_CODE_DEVELOPER (mind. 4).
// Ohne Volume wird nichts archiviert, ein Zugang ohne Wert ist gesperrt.
// Passwörter stehen nur in Railway, nie im Code, in Antworten oder im Protokoll.
const express = require('express');
const { createHmac, randomBytes, timingSafeEqual } = require('crypto');
const { readdir, readFile, writeFile, mkdir, rename, unlink, stat, statfs } = require('fs/promises');
const path = require('path');
const { sendZip } = require('./zip');

const BASE = process.env.INTERIOR_ARCHIVE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const DIR = BASE ? path.join(BASE, 'interieur-bilder') : '';
const MAX_ZIP = 3.9e9; // darüber bräuchte es ZIP64
const EXT = { 'image/png': 'png', 'image/webp': 'webp' };
const NAME = /^\d{8}-\d{6}-[a-f0-9]{8}$/;
const MAX_AGE = 7 * 24 * 3600; // Anmeldung gilt 7 Tage
// Zugänge. perDay = Fehlversuche, nach denen das Konto für alle bis zu 24 h gesperrt ist:
// der kurze Code des Developers verträgt nur wenige (10.000 Möglichkeiten).
const USERS = {
  admin: { env: 'FOTOS_PASSWORT_ADMIN', min: 8, perDay: 60 },
  developer: { env: 'FOTOS_CODE_DEVELOPER', min: 4, perDay: 15 }
};
const password = (u) => { const p = process.env[USERS[u].env] || ''; return p.length >= USERS[u].min ? p : ''; };
const ready = () => Object.keys(USERS).some(password);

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
    console.log(`[archiv] gespeichert ${name}, ${Math.round(buf.length / 1024)} KB`);
    return true;
  } catch (e) { console.error('[archiv] FEHLER beim Speichern:', e.message); return false; }
}

// Zufälliger Schlüssel für die Anmelde-Cookies, unabhängig von den Passwörtern: Sonst
// ließe sich der kurze Code an der Anmeldesperre vorbei über gefälschte Cookies raten.
let secret = randomBytes(32);
async function loadSecret() {
  if (!BASE) return;
  const f = path.join(BASE, '.fotos-schluessel');
  try {
    const b = await readFile(f).catch(() => null);
    if (b && b.length === 32) secret = b;
    else { await mkdir(BASE, { recursive: true }); await writeFile(f, secret, { mode: 0o600 }); }
  } catch (e) { console.warn('[fotos] Schlüssel nicht gespeichert, Anmeldungen gelten bis zum Neustart:', e.message); }
}
const hmac = (text) => createHmac('sha256', secret).update(text);
const same = (a, b) => timingSafeEqual(hmac('v' + a).digest(), hmac('v' + b).digest());
// Das Passwort steckt mit in der Unterschrift: Ein neues Passwort beendet alle alten Anmeldungen.
const sign = (u, exp) => hmac(`sitzung|${u}|${exp}|${hmac('pw|' + password(u)).digest('hex')}`).digest('hex');
function loggedIn(req) {
  const m = /(?:^|;\s*)zw_fotos=([a-z]+)\.(\d+)\.([a-f0-9]{64})/.exec(req.headers.cookie || '');
  if (!m || !Object.prototype.hasOwnProperty.call(USERS, m[1]) || !password(m[1])) return null;
  return Number(m[2]) > Date.now() / 1000 && same(m[3], sign(m[1], m[2])) ? m[1] : null;
}

// Bremse gegen Durchprobieren: pro Anschluss nach 5 Fehlern 15 min Sperre, danach jedes
// Mal doppelt so lang (bis 24 h), dazu die Tagesgrenze je Konto über alle Anschlüsse.
const DAY = 24 * 3600e3, byIp = new Map(), byUser = new Map();
function blocked(ip, u) {
  const now = Date.now(), i = byIp.get(ip), a = byUser.get(u);
  if (a && now - a.since > DAY) byUser.delete(u);
  return !!((i && now < i.until) || (a && now - a.since <= DAY && a.n >= USERS[u].perDay));
}
function failed(ip, u) {
  const now = Date.now();
  if (byIp.size > 5000) for (const [k, v] of byIp) if (now - v.last > DAY) byIp.delete(k);
  const i = byIp.get(ip) || { n: 0, locks: 0, until: 0 };
  i.last = now;
  if (++i.n >= 5) { i.n = 0; i.until = now + Math.min(DAY, 15 * 60e3 * 2 ** i.locks++); }
  byIp.set(ip, i);
  if (u) { const a = byUser.get(u) || { n: 0, since: now }; a.n++; byUser.set(u, a); if (a.n === USERS[u].perDay) console.warn(`[fotos] Konto ${u} nach ${a.n} Fehlversuchen gesperrt`); }
}

function mount(app, mimeOf, ipOf) {
  loadSecret();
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
  r.get('/', (req, res) => res.sendFile(path.join(__dirname, 'galerie.html'), { cacheControl: false }));
  r.get('/galerie.js', (req, res) => res.sendFile(path.join(__dirname, 'galerie.js'), { cacheControl: false }));
  r.get('/galerie-texte.js', (req, res) => res.sendFile(path.join(__dirname, 'galerie-texte.js'), { cacheControl: false }));
  r.post('/login', express.json({ limit: '2kb' }), (req, res) => {
    if (!ready()) return res.status(503).json({ error: 'setup' });
    const ip = ipOf(req), b = req.body || {}, name = String(b.user || '').trim().toLowerCase();
    const u = Object.prototype.hasOwnProperty.call(USERS, name) ? name : null;
    if (blocked(ip, u || 'admin')) return res.status(429).json({ error: 'wait' });
    // Unbekannter Name und falsches Passwort sind von außen nicht zu unterscheiden.
    const ok = same(String(b.password || '').slice(0, 200), (u && password(u)) || randomBytes(16).toString('hex'));
    if (!ok || !u || !password(u)) { failed(ip, u); return res.status(401).json({ error: 'wrong' }); }
    byIp.delete(ip); byUser.delete(u);
    const exp = Math.floor(Date.now() / 1000) + MAX_AGE;
    const secure = req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : '';
    res.setHeader('Set-Cookie', `zw_fotos=${u}.${exp}.${sign(u, exp)}; Path=/fotos; Max-Age=${MAX_AGE}; HttpOnly; SameSite=Strict${secure}`);
    console.log(`[fotos] Anmeldung ${u}`);
    res.json({ ok: true });
  });
  r.post('/logout', (req, res) => { res.setHeader('Set-Cookie', 'zw_fotos=; Path=/fotos; Max-Age=0; HttpOnly; SameSite=Strict'); res.json({ ok: true }); });

  r.use((req, res, next) => (loggedIn(req) ? next() : res.status(ready() ? 401 : 503).json({ error: ready() ? 'login' : 'setup' })));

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
      await unlink(path.join(DIR, `${req.params.name}.json`)).catch(() => {});
      res.json({ ok: true });
    } catch { res.status(404).json({ error: 'missing' }); }
  });
  app.use('/fotos', r);
  console.log(`[archiv] ${DIR ? 'Speicherort ' + DIR : 'kein Volume'}, Zugänge: ${Object.keys(USERS).filter(password).join(', ') || 'keine (Galerie geschlossen)'}`);
}

module.exports = { save, mount };
