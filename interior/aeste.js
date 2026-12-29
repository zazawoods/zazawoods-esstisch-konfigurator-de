// Legt die echten Äste und Risse (schwarz gespachtelt) aus dem Holzmuster auf die Draufsicht der
// 3D-Vorlage. Die 3D-Platte ist astfrei; ohne diesen Schritt malt die KI sie oft ebenso glatt.
const path = require('path');
let sharp = null;
try { sharp = require('sharp'); } catch { /* dann ohne */ }

async function mitAesten(snapshot, muster, lage = 0) { // lage: spiegelt das Muster, damit nicht jeder Tisch dieselben Äste hat
  if (!sharp) return snapshot;
  try {
    const { data, info } = await sharp(snapshot).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info, y0 = h >> 1; // untere Hälfte = Ansicht von oben
    // Platte finden: Holz ist farbig, Hintergrund und Schatten sind grau.
    const holz = (i) => { const a = Math.max(data[i], data[i + 1], data[i + 2]), b = Math.min(data[i], data[i + 1], data[i + 2]); return a - b > 0.13 * a && a > 30; };
    let l = w, r = 0, o = h, u = y0, n = 0;
    for (let y = y0; y < h; y += 2) for (let x = 0; x < w; x += 2) if (holz(3 * (y * w + x))) { n++; if (x < l) l = x; if (x > r) r = x; if (y < o) o = y; if (y > u) u = y; }
    if (n < 5000 || r - l < 200 || u - o < 80) return snapshot;
    const bw = r - l + 1, bh = u - o + 1;
    // Muster einmal über die ganze Platte, damit die Äste groß genug sind
    const m = await sharp(muster).resize(bw, bh, { fit: 'cover', position: ['centre', 'top', 'bottom'][lage % 3] }).flop(lage % 2 === 1).flip((lage >> 1) % 2 === 1).greyscale().raw().toBuffer();
    const s = Float64Array.from(m).sort(), mitte = s[s.length >> 1];
    for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
      const i = 3 * ((y + o) * w + x + l), k = m[y * bw + x] / mitte;
      if (k < 0.86 && holz(i)) { const f = Math.max(0.1, (k - 0.3) / 0.56); for (let c = 0; c < 3; c++) data[i + c] *= f; }
    }
    return await sharp(data, { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 90 }).toBuffer();
  } catch (e) { console.error('[aeste]', e.message); return snapshot; }
}
module.exports = { mitAesten };
