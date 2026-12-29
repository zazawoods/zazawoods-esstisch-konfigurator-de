// Setzt das Zaza-Woods-Logo klein und halbtransparent unten links in jedes fertige Bild.
// Es steckt in der Datei selbst: sichtbar im Konfigurator, beim Herunterladen und in der Galerie.
const path = require('path');
const { existsSync } = require('fs');
const LOGO = path.join(__dirname, 'wasserzeichen.png'); // weiß mit weichem Schatten, Deckkraft schon enthalten
const BREITE = 0.115; // Anteil an der Bildbreite (Hochformat: an der längeren Seite gemessen)
let sharp = null;
try { sharp = require('sharp'); } catch (e) { console.error('[wasserzeichen] sharp fehlt:', e.message); }

// Wirft einen Fehler, wenn es nicht geht: Ein Bild ohne Logo darf nie zum Kunden.
async function stempeln(buf) {
  if (!sharp) throw new Error('sharp fehlt');
  const { width, height } = await sharp(buf).metadata();
  const w = Math.round(Math.max(width, height * 1.2) * BREITE), rand = Math.round(Math.min(width, height) * 0.018);
  const logo = await sharp(LOGO).resize({ width: Math.min(w, width) }).png().toBuffer({ resolveWithObject: true });
  const ort = { left: rand, top: height - logo.info.height - rand };
  // Heller Boden: dunkles Logo, sonst weißes. So ist es auf jedem Bild zu sehen.
  const feld = await sharp(buf).extract({ ...ort, width: logo.info.width, height: logo.info.height }).greyscale().raw().toBuffer();
  const hell = feld.reduce((x, y) => x + y, 0) / feld.length > 125;
  const zeichen = hell ? await sharp(logo.data).negate({ alpha: false }).png().toBuffer() : logo.data;
  return sharp(buf).composite([{ input: zeichen, ...ort }]).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
}
module.exports = { stempeln, bereit: !!sharp && existsSync(LOGO) };
