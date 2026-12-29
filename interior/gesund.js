// ─── Selbstprüfung der Bilderzeugung ────────────────────────────────────────
// Funktioniert Google nicht (Guthaben leer, Ausgabenlimit, Schlüssel, Störung), wird der Knopf in
// beiden Shops ausgeblendet und kommt von selbst zurück. Geprüft wird mit einer winzigen
// Textanfrage (kostet praktisch nichts), nie mit einem Bild. Der Production Tracker liest
// /api/interior/zustand und meldet Änderungen nur dem Admin.
const { readFileSync, writeFileSync, renameSync } = require('fs');
const path = require('path');
const BASE = process.env.INTERIOR_ARCHIVE_DIR || process.env.RAILWAY_VOLUME_MOUNT_PATH || '';
const FILE = BASE ? path.join(BASE, '.interieur-kosten.json') : '';
const PROBE_URL = process.env.INTERIOR_API_URL || 'https://generativelanguage.googleapis.com/v1beta/interactions';
const PROBE_MODEL = process.env.INTERIOR_PROBE_MODEL || 'gemini-flash-lite-latest';
const TAKT = Number(process.env.INTERIOR_PROBE_MS) || 60e3; // so oft wird nachgesehen
const RUHE = 10 * TAKT; // ohne Störung nur alle 10 Minuten

// Preise in USD je Token (Nano Banana 3, Dez. 2026): Eingabe, Text und Denken, Bild
const PREIS = { ein: 1.5e-6, text: 7.5e-6, bild: 30e-6 };
let kosten = 0, bilder = 0;
try { const k = JSON.parse(readFileSync(FILE, 'utf8')); kosten = Number(k.kosten) || 0; bilder = Number(k.bilder) || 0; } catch { /* noch keine Datei */ }
function buche(u) {
  if (!u) return;
  const bild = (u.output_tokens_by_modality || []).filter((x) => x.modality === 'image').reduce((s, x) => s + x.tokens, 0);
  kosten += (u.total_input_tokens || 0) * PREIS.ein + ((u.total_output_tokens || 0) - bild + (u.total_thought_tokens || 0)) * PREIS.text + bild * PREIS.bild;
  if (bild) bilder++;
  if (FILE) try { writeFileSync(`${FILE}.tmp`, JSON.stringify({ kosten, bilder })); renameSync(`${FILE}.tmp`, FILE); } catch (e) { console.warn('[gesund] Kosten nicht gespeichert:', e.message); }
}

let grund = null, seit = new Date().toISOString(), wieder = 0, stufe = 0, fehler = 0, probeFehler = 0, zuletzt = 0, laeuft = false;
function stoerung(g) {
  if (grund !== g) { grund = g; seit = new Date().toISOString(); console.error('[gesund] Knopf ausgeblendet:', g); }
  wieder = Date.now() + (g === 'google' ? Math.min(60, 10 * 2 ** stufe++) * TAKT : 2 * TAKT);
}
function gut() { // ein Bild ist gelungen
  fehler = probeFehler = stufe = 0;
  frei();
}
function frei() { if (grund) { console.log('[gesund] Knopf wieder da, war:', grund); grund = null; seit = new Date().toISOString(); } }
const art = (status, text) => status === 402 || /spend|credit|prepay|billing|balance/i.test(text) ? 'guthaben'
  : status === 401 || status === 403 || /api key/i.test(text) ? 'schluessel' : null;
// Fehlgeschlagenes Bild. Bei Fotos vom eigenen Raum kann das Foto schuld sein, das zählt nur bei klaren Gründen.
function schlecht(status, text, raum) {
  const a = art(status, text);
  if (a) stoerung(a); else if (!raum && status !== 429 && ++fehler >= 2) stoerung('google');
  return !!a;
}
async function pruefe() {
  if (laeuft || !process.env.GEMINI_API_KEY) return;
  if (grund ? Date.now() < wieder : Date.now() - zuletzt < RUHE) return;
  laeuft = true; zuletzt = Date.now();
  try {
    let status = 0, text = '';
    try {
      const r = await fetch(PROBE_URL, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
        body: JSON.stringify({ model: PROBE_MODEL, input: [{ type: 'text', text: 'Answer with: ok' }], generation_config: { max_output_tokens: 16 } }) });
      status = r.status; text = await r.text();
    } catch (e) { text = e.message; }
    const a = art(status, text);
    probe = { status, text: status === 200 ? '' : text.slice(0, 200), zeit: new Date().toISOString() };
    if (a) return stoerung(a);
    if (status === 0 || status >= 500) { if (++probeFehler >= 2 || grund) stoerung('google'); return; }
    if (status === 429 && grund) { wieder = Date.now() + 2 * TAKT; return; }
    probeFehler = 0;
    if (grund === 'google') fehler = 1; // auf Probe wieder zeigen: ein weiterer Fehler blendet sofort aus
    frei();
  } finally { laeuft = false; }
}
let probe = null;
setInterval(() => pruefe().catch(() => {}), TAKT).unref();
setTimeout(() => pruefe().catch(() => {}), Math.min(5000, TAKT)).unref();
module.exports = { buche, gut, schlecht, ok: () => !grund, stand: () => ({ grund, seit, kosten: Math.round(kosten * 1000) / 1000, bilder }), probe: () => probe };
