// Setzt das Zaza-Woods-Logo klein und halbtransparent unten links in jedes fertige Bild.
// Es steckt in der Datei selbst: sichtbar im Konfigurator, beim Herunterladen und in der Galerie.
const path = require('path');
const LOGO = path.join(__dirname, 'wasserzeichen.png'); // weiß mit weichem Schatten, Deckkraft schon enthalten
const BREITE = 0.115; // Anteil an der Bildbreite (Hochformat: an der längeren Seite gemessen)
let sharp = null;
try { sharp = require('sharp'); } catch (e) { console.error('[wasserzeichen] sharp fehlt:', e.message); }

async function stempeln(buf) {
  if (!sharp) return buf;
  try {
    const { width, height } = await sharp(buf).metadata();
    const w = Math.round(Math.max(width, height * 1.2) * BREITE), rand = Math.round(Math.min(width, height) * 0.018);
    const logo = await sharp(LOGO).resize({ width: Math.min(w, width) }).png().toBuffer({ resolveWithObject: true });
    return await sharp(buf).composite([{ input: logo.data, left: rand, top: height - logo.info.height - rand }]).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
  } catch (e) { console.error('[wasserzeichen]', e.message); return buf; } // lieber ohne Logo als gar kein Bild
}
module.exports = { stempeln };
