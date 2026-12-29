// Interieur-Ansicht: Button + Dialog. Wird von app.js geladen.
import * as THREE from 'three';

// Leer = dieser Server. Der niederländische Konfigurator nutzt dieselbe Datei mit übersetzten Texten
// (tools/interieur-nl.py) und ruft damit diesen Server auf: ein Schlüssel, ein Limit, eine Galerie.
export const API = '', SHOP = '';
const voll = (u) => (u[0] === '/' ? API + u : u);

const STYLES = [['skandi', 'Skandinavisch'], ['modern', 'Modern'], ['loft', 'Industrial Loft'], ['landhaus', 'Landhaus']];
const ERRORS = {
  no_key: 'Die Interieur-Ansicht ist gerade nicht verfügbar. Bitte versuchen Sie es später noch einmal.',
  busy: 'Es werden gerade schon mehrere Bilder für Sie erstellt. Bitte warten Sie einen Moment.',
  daily_limit: 'Heute wurden bereits sehr viele Bilder erstellt. Bitte versuchen Sie es morgen wieder.',
  room: 'Dieses Foto konnte nicht verwendet werden. Bitte wählen Sie ein anderes Foto (JPG oder PNG).',
  unsupported: 'Für diese Kombination ist die Interieur-Ansicht noch nicht verfügbar.'
};
const WAIT = ['Ihr Tisch wird vorbereitet…', 'Der Raum wird eingerichtet…', 'Licht und Schatten werden gesetzt…', 'Gleich sind Ihre Bilder fertig…'];
const MERKEN = 'zw-interieur-bilder'; // Bilder dieser Browser-Sitzung, verschwinden mit dem Tab
const svg = (d) => `<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true">${d}</svg>`;
const LADEN = svg('<path d="M12 4v11M7 11l5 5 5-5M4 20h16"/>');
const PFEIL_L = svg('<path d="M15 5l-7 7 7 7"/>'), PFEIL_R = svg('<path d="M9 5l7 7-7 7"/>');

const CSS = `
.interior-btn{position:absolute;top:24px;left:50%;transform:translateX(-50%);height:44px;padding:0 20px;border-radius:22px;border:1px solid var(--color-border);background:var(--color-white);color:var(--color-text);font-family:inherit;font-size:14px;font-weight:500;display:flex;align-items:center;gap:8px;cursor:pointer;box-shadow:var(--shadow-sm);white-space:nowrap;z-index:5}
.interior-btn:hover{background:var(--color-text);color:var(--color-white)}
.interior-pop[hidden],.interior-btn[hidden]{display:none!important}
.interior-pop{position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;padding:16px}
.interior-box{background:#fff;border-radius:16px;width:min(920px,100%);max-height:100%;overflow:auto;padding:20px;position:relative;box-sizing:border-box}
.interior-box h3{margin:0 44px 4px 0;font-size:18px;font-weight:600}
.interior-sum{margin:0 0 14px;font-size:13px;line-height:1.45;color:#666}
.interior-x{position:absolute;top:10px;right:10px;width:40px;height:40px;border:0;background:none;font-size:26px;line-height:1;color:#666;cursor:pointer}
.interior-stage{position:relative;aspect-ratio:16/9;max-height:52vh;max-width:100%;margin:0 auto;border-radius:10px;overflow:hidden;background:#f0eeea}
.interior-stage{-webkit-touch-callout:none;-webkit-user-select:none;user-select:none}
.interior-stage img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.interior-narrow{display:none}
.interior-stage.busy img{filter:blur(5px) brightness(.9)}
.interior-wait{position:absolute;inset:0;display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:#222;font-size:15px;font-weight:500;text-align:center}
.interior-stage.busy .interior-wait{display:flex}
.interior-wait span{background:rgba(255,255,255,.92);padding:8px 16px;border-radius:18px}
.interior-tag{position:absolute;left:10px;top:10px;background:rgba(255,255,255,.92);font-size:12px;padding:5px 10px;border-radius:12px}
.interior-note{min-height:18px;margin:8px 0 12px;font-size:12px;line-height:1.45;color:#666}
.interior-note.err{color:#a3341f;font-size:14px}
.interior-row{display:flex;flex-wrap:wrap;gap:8px}
.interior-row+.interior-row{margin-top:14px}
.interior-row button,.interior-row a{min-height:44px;padding:0 16px;border-radius:8px;border:1px solid #d5d1ca;background:#fff;color:#222;font-family:inherit;font-size:14px;font-weight:500;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;text-decoration:none;box-sizing:border-box}
.interior-row [aria-pressed=true]{border-color:#c4955a;background:#fbf6ef;box-shadow:inset 0 0 0 1px #c4955a}
.interior-row .main{background:#c4955a;border-color:#c4955a;color:#fff;flex:1 1 220px}
.interior-row button:disabled{opacity:.5;cursor:default}
.interior-row [hidden],.interior-tag[hidden]{display:none}

.interior-stage.room img{object-fit:contain}
.interior-limit{margin:-8px 0 12px;font-size:11.5px;line-height:1.4;color:#777}
.interior-or{margin:14px 0 8px;font-size:13px;color:#666}
.interior-box [hidden]{display:none!important}
.interior-stage.bild{cursor:zoom-in}
.interior-nav,.interior-gross{position:absolute;width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#222;cursor:pointer;display:flex;align-items:center;justify-content:center;box-shadow:0 1px 5px rgba(0,0,0,.25);padding:0}
.interior-nav{top:50%;margin-top:-22px}
.interior-nav.l{left:10px}.interior-nav.r{right:10px}
.interior-gross{right:10px;bottom:10px}
.interior-zahl{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:rgba(0,0,0,.6);color:#fff;font-size:12px;padding:4px 11px;border-radius:12px}
.interior-stage.busy .interior-nav,.interior-stage.busy .interior-gross,.interior-stage.busy .interior-zahl{display:none}
.interior-serie{margin:0 0 12px}
.interior-serie p{margin:0 0 6px;font-size:12px;color:#666}
.interior-serie div{display:flex;gap:8px;overflow-x:auto;padding:2px}
.interior-serie button{flex:0 0 auto;width:84px;height:52px;padding:0;border:0;border-radius:7px;overflow:hidden;cursor:pointer;background:#f0eeea}
.interior-serie button[aria-pressed=true]{box-shadow:0 0 0 2px #c4955a}
.interior-serie button:disabled{opacity:.6}
.interior-serie img{width:100%;height:100%;object-fit:cover;display:block;pointer-events:none}
.interior-lupe{position:fixed;inset:0;z-index:10000;background:#111;touch-action:none;overflow:hidden;-webkit-user-select:none;user-select:none}
.interior-lupe>img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;transform-origin:50% 50%;pointer-events:none}
.interior-lupe .interior-x{color:#222;background:rgba(255,255,255,.92);border-radius:50%;width:44px;height:44px;top:12px;right:12px}
.interior-lupe .interior-werk{position:absolute;left:50%;bottom:34px;transform:translateX(-50%);display:flex;align-items:center;gap:4px;background:rgba(255,255,255,.94);border-radius:24px;padding:2px 6px;color:#222;font-size:13px;white-space:nowrap}
.interior-werk button{width:44px;height:44px;border:0;background:none;font-size:22px;line-height:1;color:#222;cursor:pointer}
.interior-werk button:disabled{opacity:.35}
.interior-werk span{min-width:46px;text-align:center}
.interior-lupe small{position:absolute;left:12px;right:12px;bottom:10px;text-align:center;font-size:11px;color:#cfcfcf}
.interior-lupe .interior-laden{position:absolute;top:12px;left:12px;width:44px;height:44px;border:0;border-radius:50%;background:rgba(255,255,255,.92);color:#222;cursor:pointer;display:flex;align-items:center;justify-content:center;padding:0}
.interior-row .interior-laden svg{margin-right:8px}
.interior-ki{margin:0 0 12px;font-size:11.5px;line-height:1.4;color:#777}
.interior-limit{margin-bottom:2px!important}
@media(max-width:900px){.interior-lupe .interior-nav{top:auto;bottom:88px}.interior-wide{display:none}.interior-narrow{display:inline}.interior-btn{top:14px;height:35px;padding:0 13px;font-size:12px}.interior-box{padding:16px}.interior-row button,.interior-row a{flex:1 1 40%;padding:0 10px}}
@media(max-width:400px){.interior-btn{left:calc(50% + 18px)}}
@media(max-width:345px){.interior-btn{padding:0 10px}.interior-btn svg{display:none}}
@media(min-width:901px) and (max-height:940px){.interior-stage{max-height:36vh}.interior-serie button{width:70px;height:42px}}
@media(min-width:901px) and (max-height:740px){.interior-stage{max-height:30vh}}
@media(prefers-reduced-motion:reduce){.interior-wait .mini-spinner{animation-duration:3s}}`;

export function initInterior(cfg) {
  // Metallfarben sind nur in der RAL-Testversion (?ral=1) wählbar. Sonst immer
  // Schwarz, auch wenn ein alter Link etwas anderes enthält (z. B. powder=white).
  if (new URLSearchParams(location.search).get('ral') !== '1' && cfg.state.powderCoat !== 'black') {
    cfg.state.powderCoat = 'black';
    try { cfg.applyPowderCoatToActiveLeg(); cfg.updateSummary(); } catch (e) { /* Modell lädt noch */ }
  }

  const style = document.createElement('style');
  style.textContent = CSS;
  document.head.append(style);

  const btn = document.createElement('button');
  btn.className = 'interior-btn';
  btn.type = 'button';
  btn.innerHTML = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M3 10.5 12 3l9 7.5V21H3z"/><path d="M8 21v-6h8v6"/></svg><span class="interior-wide">Im Interieur ansehen</span><span class="interior-narrow">Interieur-Foto erstellen</span>';
  document.getElementById('viewer').append(btn);

  const pop = document.createElement('div');
  pop.className = 'interior-pop';
  pop.hidden = true;
  pop.innerHTML = `
    <div class="interior-box" role="dialog" aria-modal="true" aria-labelledby="interior-title">
      <button type="button" class="interior-x" aria-label="Schließen">&times;</button>
      <h3 id="interior-title">Ihr Tisch im Interieur</h3>
      <p class="interior-sum"></p>
      <div class="interior-stage"><img alt=""><div class="interior-wait"><div class="mini-spinner"></div><span role="status"></span></div><span class="interior-tag" hidden></span><button type="button" class="interior-nav l" aria-label="Vorheriges Bild" hidden>${PFEIL_L}</button><button type="button" class="interior-nav r" aria-label="Nächstes Bild" hidden>${PFEIL_R}</button><span class="interior-zahl" hidden></span><button type="button" class="interior-gross" aria-label="Bild vergrößern" hidden>${svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>')}</button></div>
      <p class="interior-note" aria-live="polite"></p>
      <div class="interior-serie" hidden><p>Ihre Bilder aus dieser Sitzung</p><div role="group" aria-label="Ihre Bilder aus dieser Sitzung"></div></div>
      <p class="interior-limit"></p>
      <p class="interior-ki">Die Bilder werden mit künstlicher Intelligenz (KI) erstellt. Farbe, Maserung, Größe und Details können vom echten Produkt abweichen. Maßgeblich ist Ihre Konfiguration.</p>
      <div class="interior-row"><button type="button" class="interior-up"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="margin-right:8px"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg><span>Foto vom eigenen Raum hochladen</span></button><button type="button" class="interior-del" hidden>Foto entfernen</button><input type="file" class="interior-file" accept="image/*" aria-label="Foto vom eigenen Raum" hidden></div>
      <p class="interior-or">oder Wohnstil wählen:</p>
      <div class="interior-row interior-styles" role="group" aria-label="Wohnstil">${STYLES.map(([id, n]) => `<button type="button" data-style="${id}">${n}</button>`).join('')}</div>
      <div class="interior-row"><button type="button" class="main interior-go">Bild erstellen</button><button type="button" class="interior-zwei" hidden>Zweite Ansicht erstellen</button><button type="button" class="interior-cart" hidden>In den Warenkorb</button><button type="button" class="interior-laden" hidden>${LADEN}<span>Bild herunterladen</span></button></div>
    </div>`;
  document.body.append(pop);
  const lupe = document.createElement('div');
  lupe.className = 'interior-lupe';
  lupe.hidden = true;
  lupe.style.display = 'none';
  lupe.setAttribute('role', 'dialog');
  lupe.setAttribute('aria-modal', 'true');
  lupe.setAttribute('aria-label', 'Bild in groß');
  lupe.innerHTML = `<img alt=""><button type="button" class="interior-x" aria-label="Große Ansicht schließen">&times;</button><button type="button" class="interior-nav l" aria-label="Vorheriges Bild">${PFEIL_L}</button><button type="button" class="interior-nav r" aria-label="Nächstes Bild">${PFEIL_R}</button><button type="button" class="interior-laden" aria-label="Bild herunterladen">${LADEN}</button><div class="interior-werk"><button type="button" class="minus" aria-label="Verkleinern">−</button><span aria-live="polite">100 %</span><button type="button" class="plus" aria-label="Vergrößern">+</button></div><small>KI-Bild, kann vom echten Produkt abweichen</small>`;
  document.body.append(lupe);

  const $ = (s) => pop.querySelector(s);
  const stage = $('.interior-stage'), img = $('.interior-stage img'), note = $('.interior-note'), go = $('.interior-go');
  const zweiKnopf = $('.interior-zwei');
  const cart = $('.interior-cart'), tag = $('.interior-tag'), wait = $('.interior-wait span');
  const up = $('.interior-up'), del = $('.interior-del'), file = $('.interior-file');
  let room = null; // { url, ratio } – Foto bleibt nur in dieser geöffneten Seite
  let current = 'modern', snap = null, model = null, config = null, run = 0, ctrl = null, timer = null;
  // Tageslimit: Zufallsnummer für dieses Gerät, enthält nichts über den Kunden.
  let quota = { limit: 3, rest: null, reset: null }, geraet = '';
  try { geraet = localStorage.getItem('zw-interieur-geraet') || ''; } catch (e) { /* gesperrt: Server zählt nach Anschluss */ }
  function eigeneNummer() {
    if (!geraet) {
      geraet = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem('zw-interieur-geraet', geraet); if (localStorage.getItem('zw-interieur-geraet') !== geraet) geraet = ''; } catch (e) { geraet = ''; }
    }
    return geraet;
  }
  const kopf = (extra) => ({ ...extra, ...(geraet ? { 'X-ZW-Geraet': geraet } : {}) });
  const gesperrt = () => quota.limit > 0 && quota.rest === 0 && (!quota.reset || quota.reset > Date.now());
  function wannFrei() {
    if (!quota.reset) return '';
    const d = new Date(quota.reset), uhr = d.toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' });
    return ` Neue Anfragen sind ${d.toDateString() === new Date().toDateString() ? 'heute' : 'morgen'} ab ${uhr} Uhr möglich.`;
  }
  const limitText = () => `Sie haben das Limit von ${quota.limit} Anfragen pro Tag erreicht. Es wird 24 Stunden nach Ihrer ersten Anfrage zurückgesetzt.${wannFrei()}`;
  function zeigeLimit(j) {
    if (j && typeof j.limit === 'number') quota = { limit: j.limit, rest: j.rest, reset: j.reset };
    const p = $('.interior-limit');
    p.hidden = !quota.limit;
    p.textContent = `Maximal ${quota.limit} Anfragen mit je 2 Bildern pro Tag und Gerät.` + (gesperrt() ? ` Tageslimit erreicht.${wannFrei()}` : quota.rest !== null && quota.rest < quota.limit ? ` Noch ${quota.rest} übrig.` : '');
    go.disabled = stage.classList.contains('busy') || gesperrt();
  }
  const anfragen = new WeakMap(); // Anfrage zu einem Bild, für die zweite Ansicht (nur bis zum Neuladen)
  const offen = (a) => !!a && a.urls.length === 1 && anfragen.has(a);
  const shown = {}; // Tisch + Stil → nächste Bildvariante

  // ── Bilder dieser Sitzung ──
  // [{ urls, tisch, text, stil, raum }], neueste zuerst. Fotos im eigenen Raum bleiben nur im Browser des Kunden.
  let serie = [], akt = null, nr = 0; // akt = gezeigte Anfrage (null = 3D-Vorschau), nr = Bild darin
  try { const a = JSON.parse(sessionStorage.getItem(MERKEN) || '[]'); if (Array.isArray(a)) serie = a.filter((x) => x && Array.isArray(x.urls) && x.urls.length && x.urls.every((u) => /^(\/api\/interior\/image\/[a-z0-9-]+\.jpg|data:image\/jpeg;base64,[A-Za-z0-9+/=]+)$/.test(u))); } catch (e) { /* ohne Speicher nur bis zum Neuladen */ }
  function merken() {
    // Wird der Speicher zu voll, fallen die ältesten Bilder zuerst weg.
    for (let n = serie.length; n >= 0; n--) try { sessionStorage.setItem(MERKEN, JSON.stringify(serie.slice(0, n))); return; } catch (e) { /* kürzer versuchen */ }
  }
  const tischId = () => JSON.stringify(config);
  function leiste() {
    const box = $('.interior-serie'), zeile = box.querySelector('div');
    box.hidden = !serie.length;
    zeile.textContent = '';
    serie.forEach((a) => a.urls.forEach((u, i) => {
      const b = document.createElement('button'), m = document.createElement('img');
      b.type = 'button'; m.src = voll(u); m.alt = '';
      b.setAttribute('aria-label', `Bild ${i + 1}: ${a.text}`);
      b.setAttribute('aria-pressed', String(a === akt && i === nr));
      b.disabled = stage.classList.contains('busy');
      m.addEventListener('error', () => weg(a, u));
      b.addEventListener('click', () => zeige(a, i));
      b._bild = [a, i];
      b.append(m); zeile.append(b);
    }));
  }
  function weg(a, u) { // Bild gibt es auf dem Server nicht mehr
    a.urls = a.urls.filter((x) => x !== u);
    if (!a.urls.length) serie = serie.filter((x) => x !== a);
    merken();
    if (a === akt) { if (a.urls.length) zeige(a, 0); else reset(); } else leiste();
  }
  function zeige(a, i) {
    akt = a; nr = (i + a.urls.length) % a.urls.length;
    img.src = voll(a.urls[nr]);
    img.alt = a.raum ? 'KI-Visualisierung Ihres Tisches in Ihrem Raum' : 'KI-Visualisierung Ihres Tisches in einem Wohnraum';
    stage.classList.add('bild');
    stage.classList.toggle('room', !!a.raum);
    stage.style.aspectRatio = a.raum ? String(a.raum) : '';
    tag.hidden = false;
    tag.textContent = a.demo ? 'Beispielbild (Test)' : 'KI-Visualisierung';
    const mehr = offen(a), zwei = a.urls.length > 1, selbe = a.tisch === tischId();
    stage.querySelectorAll('.interior-nav').forEach((b) => { b.hidden = !zwei && !(mehr && b.classList.contains('r')); });
    $('.interior-zahl').hidden = !zwei && !mehr;
    $('.interior-zahl').textContent = `${nr + 1} / ${mehr ? 2 : a.urls.length}`;
    zweiKnopf.hidden = !mehr;
    $('.interior-gross').hidden = $('.interior-laden').hidden = false;
    // Älteres Bild mit anderer Konfiguration: klar dazuschreiben, nichts Falsches in den Warenkorb legen.
    cart.hidden = !selbe;
    message((selbe ? '' : 'Dieses Bild zeigt eine frühere Auswahl: ' + a.text + '. ') + (zwei ? 'Mit den Pfeilen wechseln Sie zwischen den Bildern. ' : mehr ? 'Eine zweite Ansicht dieses Tisches ist inklusive und zählt nicht extra. ' : '') + 'Zum Vergrößern auf das Bild tippen.');
    leiste();
    if (!lupe.hidden) lupeZeige();
  }
  const blaettern = (d) => { if (akt && akt.urls.length > 1) zeige(akt, nr + d); else if (d > 0 && offen(akt)) zweite(); };

  // ── Große Ansicht: Tasten, Mausrad, zwei Finger, Doppeltipp, Ziehen ──
  const gross = lupe.querySelector('img');
  let z = 1, vx = 0, vy = 0;
  const finger = new Map();
  let griff = null, tipp = 0, bewegt = 0;
  function lage() {
    const mx = Math.max(0, (z - 1) * innerWidth / 2), my = Math.max(0, (z - 1) * innerHeight / 2);
    vx = Math.min(mx, Math.max(-mx, vx)); vy = Math.min(my, Math.max(-my, vy));
    gross.style.transform = `translate(${vx}px,${vy}px) scale(${z})`;
    lupe.querySelector('.interior-werk span').textContent = `${Math.round(z * 100)} %`;
    lupe.querySelector('.minus').disabled = z <= 1;
    lupe.querySelector('.plus').disabled = z >= 4;
    lupe.style.cursor = z > 1 ? 'grab' : 'zoom-in';
  }
  function zoom(neu, px = innerWidth / 2, py = innerHeight / 2) {
    neu = Math.min(4, Math.max(1, neu));
    const cx = px - innerWidth / 2, cy = py - innerHeight / 2, k = neu / z;
    vx = cx - (cx - vx) * k; vy = cy - (cy - vy) * k; z = neu;
    lage();
  }
  function lupeZeige() {
    gross.src = voll(akt.urls[nr]); gross.alt = img.alt;
    lupe.querySelectorAll('.interior-nav').forEach((b) => { b.style.display = akt.urls.length > 1 || (offen(akt) && b.classList.contains('r')) ? '' : 'none'; });
    z = 1; vx = vy = 0; lage();
  }
  function lupeAuf() { if (!akt || stage.classList.contains('busy')) return; lupe.hidden = false; lupe.style.display = ''; lupeZeige(); lupe.querySelector('.interior-x').focus(); }
  function lupeZu() { lupe.hidden = true; lupe.style.display = 'none'; finger.clear(); griff = null; $('.interior-gross').focus(); }

  function readConfig() {
    const s = cfg.state, leg = cfg.legObjects[cfg.activeLegIndex];
    return {
      shape: s.shape, color: s.color, length: s.length, width: s.shape === 'round' ? s.length : s.width,
      thickness: cfg.getThicknessCm(), edge: s.edge, powder: s.powderCoat,
      leg: String(s.zwLegName || (leg && leg.displayName) || '').replace(/ \((Holz|Metall)\)$/, '')
    };
  }

  // Immer derselbe Blickwinkel, egal wie der Kunde den Tisch gedreht hat.
  function snapshot() {
    const { renderer, camera, controls, scene } = cfg;
    const old = { up: camera.up.clone(), pos: camera.position.clone(), quat: camera.quaternion.clone(), aspect: camera.aspect, ratio: renderer.getPixelRatio(), size: renderer.getSize(new THREE.Vector2()) };
    try {
      const box = new THREE.Box3().setFromObject(cfg.tabletopObject || cfg.currentModel);
      const c = box.getCenter(new THREE.Vector3()), size = box.getSize(new THREE.Vector3());
      const d = Math.max(size.x, size.z * 1.4);
      renderer.setPixelRatio(1);
      renderer.setSize(1280, 720, false);
      camera.aspect = 16 / 9;
      camera.position.set(c.x + d * 0.62, c.y + d * 0.3, c.z + d * 1.15);
      camera.lookAt(c.x, c.y - size.y / 2 - 0.3 * (d / 2.4), c.z);
      camera.updateProjectionMatrix();
      renderer.render(scene, camera);
      const preview = renderer.domElement.toDataURL('image/jpeg', 0.9);
      // Für die KI zusätzlich senkrecht von oben: legt den Umriss der Platte fest.
      const both = document.createElement('canvas');
      both.width = 1280; both.height = 1440;
      const ctx = both.getContext('2d');
      ctx.drawImage(renderer.domElement, 0, 0);
      const fov = camera.fov * Math.PI / 180;
      const dist = Math.max(size.z / 2, size.x / 2 / camera.aspect) / Math.tan(fov / 2) * 1.25;
      const fog = scene.fog;
      camera.up.set(0, 0, -1);
      camera.position.set(c.x, c.y + dist, c.z);
      camera.lookAt(c.x, c.y, c.z);
      scene.fog = null;
      try { renderer.render(scene, camera); } finally { scene.fog = fog; }
      ctx.drawImage(renderer.domElement, 0, 720);
      return { preview, model: both.toDataURL('image/jpeg', 0.9) };
    } finally {
      camera.up.copy(old.up);
      renderer.setPixelRatio(old.ratio);
      renderer.setSize(old.size.x, old.size.y);
      camera.aspect = old.aspect;
      camera.position.copy(old.pos);
      camera.quaternion.copy(old.quat);
      camera.updateProjectionMatrix();
      controls.update();
      renderer.render(scene, camera);
    }
  }

  function setBusy(on) {
    stage.classList.toggle('busy', on);
    go.disabled = on || gesperrt();
    pop.querySelectorAll('[data-style],.interior-up,.interior-del,.interior-serie button').forEach((b) => { b.disabled = on; });
    clearInterval(timer);
    if (on) { let i = 0; wait.textContent = WAIT[0]; timer = setInterval(() => { i = Math.min(i + 1, WAIT.length - 1); wait.textContent = WAIT[i]; }, 6000); }
  }
  function pick(id) {
    current = id;
    pop.querySelectorAll('[data-style]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.style === id)));
  }
  function message(text, isError) { note.textContent = text; note.classList.toggle('err', !!isError); }
  const handy = () => window.matchMedia('(max-width:900px)').matches; // dort öffnet der Knopf Kamera oder Galerie
  function reset() {
    img.src = room ? room.url : snap;
    img.alt = room ? 'Foto Ihres Raums' : 'Ihr Tisch in der 3D-Vorschau';
    akt = null; nr = 0;
    stage.classList.remove('bild');
    stage.querySelectorAll('.interior-nav,.interior-zahl,.interior-gross').forEach((b) => { b.hidden = true; });
    leiste();
    stage.classList.toggle('room', !!room);
    stage.style.aspectRatio = room ? String(room.ratio) : '';
    cart.hidden = tag.hidden = zweiKnopf.hidden = $('.interior-laden').hidden = true;
    // Eigenes Foto und Wohnstil schließen sich aus.
    $('.interior-styles').hidden = $('.interior-or').hidden = !!room;
    del.hidden = !room;
    up.querySelector('span').textContent = room ? 'Anderes Foto wählen' : handy() ? 'Foto vom eigenen Raum machen' : 'Foto vom eigenen Raum hochladen';
    go.textContent = room ? 'Tisch in meinen Raum stellen' : 'Bild erstellen';
    message(room
      ? 'Ihr Foto wird zum Erstellen der Bilder an Google übermittelt und von uns nicht gespeichert. Bitte keine Fotos mit Personen verwenden.'
      : (handy() ? 'Wählen Sie einen Wohnstil oder machen Sie ein Foto Ihres Raums.' : 'Wählen Sie einen Wohnstil oder laden Sie ein Foto Ihres Raums hoch.') + ' Das Erstellen kann bis zu einer Minute dauern.');
  }

  // Verkleinern und neu speichern: schneller Upload, Drehung stimmt, und
  // Zusatzdaten wie der Aufnahmeort werden dabei entfernt.
  async function loadRoom(f) {
    const src = URL.createObjectURL(f);
    try {
      const pic = new Image();
      pic.src = src;
      await pic.decode();
      const w = pic.naturalWidth, h = pic.naturalHeight;
      if (Math.min(w, h) < 300) throw new Error('zu klein');
      const k = Math.min(1, 1536 / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.round(w * k); c.height = Math.round(h * k);
      const x = c.getContext('2d');
      x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      x.drawImage(pic, 0, 0, c.width, c.height);
      room = { url: c.toDataURL('image/jpeg', 0.88), ratio: c.width / c.height };
      reset();
    } catch (e) { reset(); message(ERRORS.room, true); }
    finally { URL.revokeObjectURL(src); }
  }

  async function open() {
    btn.disabled = true;
    try {
      if (cfg._waitForSceneTextures) await cfg._waitForSceneTextures(8000);
      config = readConfig();
      ({ preview: snap, model } = snapshot());
    } catch (e) {
      console.warn('[interior]', e);
      cfg.showToast('Die Interieur-Ansicht ist gerade nicht verfügbar.');
      return;
    } finally { btn.disabled = false; }
    $('.interior-sum').textContent = cfg.getConfigSummaryText().join(' · ');
    reset();
    // Zuletzt erstellte Bilder wieder zeigen, am liebsten die zu genau diesem Tisch. Hat der Kunde den
    // Tisch geändert, steht das dabei, und die Leiste führt zu allen Bildern der Sitzung.
    const schon = serie.find((a) => a.tisch === tischId()) || serie[0];
    if (schon) { zeige(schon, 0); go.textContent = room ? go.textContent : schon.tisch === tischId() ? 'Neues Bild erstellen' : 'Bild vom neuen Tisch erstellen'; }
    pop.hidden = false;
    go.focus();
    zeigeLimit();
    try { // Reststand holen, damit ein erreichtes Limit sofort sichtbar ist
      const r = await fetch(API + '/api/interior/status' + SHOP, { headers: kopf() });
      const j = await r.json();
      if (r.ok && j.live === false && !stage.classList.contains('busy')) return aus(true);
      zeigeLimit(j);
      if (gesperrt() && !stage.classList.contains('busy')) message(limitText(), true);
    } catch (e) { /* der Server prüft ohnehin beim Erstellen */ }
  }
  // Funktioniert die Erstellung gerade nicht, verschwindet der Knopf und kommt von selbst zurück.
  function aus(gleich) {
    btn.hidden = true;
    if (gleich && !pop.hidden && !akt) { close(); cfg.showToast('Die Interieur-Ansicht ist gerade nicht verfügbar.'); }
    else if (gleich && !pop.hidden) go.disabled = zweiKnopf.disabled = true;
  }
  async function pruefen() {
    try {
      const r = await fetch(API + '/api/interior/status' + SHOP, { headers: kopf() }), j = await r.json();
      if (!r.ok) return;
      if (j.live === false) aus(false); else btn.hidden = zweiKnopf.disabled = false;
    } catch (e) { /* kurz ohne Netz: Knopf lassen */ }
  }
  setInterval(() => { if (!document.hidden) pruefen(); }, 120000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden) pruefen(); });
  // Läuft gerade eine Anfrage, darf sie zu Ende laufen: Die Bilder liegen danach in der Sitzung.
  function close() { if (!lupe.hidden) lupeZu(); run++; setBusy(false); pop.hidden = true; btn.focus(); }

  // Raumbilder passen nur verkleinert in den Sitzungsspeicher.
  function klein(p) {
    const k = Math.min(1, 1376 / Math.max(p.naturalWidth, p.naturalHeight)), c = document.createElement('canvas');
    c.width = Math.round(p.naturalWidth * k); c.height = Math.round(p.naturalHeight * k);
    c.getContext('2d').drawImage(p, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', 0.86);
  }

  async function generate() {
    const mine = ++run, styleId = current;
    eigeneNummer();
    const raum = room, tisch = tischId(), text = $('.interior-sum').textContent;
    const vorher = { a: akt, i: nr }, sorte = tischId() + styleId;
    ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), 200000);
    cart.hidden = tag.hidden = zweiKnopf.hidden = $('.interior-laden').hidden = true;
    message('');
    setBusy(true);
    let error = null;
    try {
      const variant = (shown[sorte] ?? serie.filter((a) => a.tisch === tischId() && a.stil === styleId && !a.raum).length) % 10;
      const auftrag = { config: { ...config, style: styleId }, snapshot: model, variant, room: raum ? raum.url : undefined };
      const r = await fetch(API + '/api/interior', {
        method: 'POST', signal: ctrl.signal, headers: kopf({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ ...auftrag, bild: 0 })
      });
      const j = await r.json().catch(() => ({}));
      zeigeLimit(j);
      const neu = Array.isArray(j.urls) ? j.urls : j.url ? [j.url] : [];
      if (!r.ok || !neu.length) error = j.error || 'failed';
      else {
        const fertig = (await Promise.all(neu.map(async (u) => { const p = new Image(); p.src = voll(u); try { await p.decode(); return [u, p]; } catch (e) { return null; } }))).filter(Boolean);
        if (!fertig.length) throw new Error('Bild nicht lesbar');
        const p = fertig[0][1];
        // Auch wenn das Fenster inzwischen zu ist: Bilder behalten, sie zählen ja zum Limit.
        const a = { urls: raum ? fertig.map((x) => klein(x[1])) : fertig.map((x) => x[0]), tisch, text, stil: styleId, demo: j.demo || undefined, raum: raum ? p.naturalWidth / p.naturalHeight : undefined };
        if (a.urls.length === 1 && !a.demo) anfragen.set(a, auftrag);
        if (!raum) shown[sorte] = variant + 1;
        serie = [a, ...serie.filter((x) => x.urls[0] !== a.urls[0])].slice(0, 12);
        merken();
        if (mine !== run) { if (!pop.hidden) leiste(); return; }
        setBusy(false);
        zeige(a, 0);
        go.textContent = 'Neues Bild erstellen';
      }
    } catch (e) { error = 'failed'; }
    finally { clearTimeout(kill); if (mine === run) setBusy(false); if (error && error !== 'limit') pruefen(); }
    // Limit erreicht: letztes Bild stehen lassen, nur den Hinweis zeigen.
    if (mine === run && error === 'limit') { if (vorher.a) zeige(vorher.a, vorher.i); message(limitText(), true); }
    else if (mine === run && error) { reset(); message(ERRORS[error] || 'Das Bild konnte nicht erstellt werden. Bitte versuchen Sie es noch einmal.', true); }
  }

  // Zweite Ansicht erst auf Wunsch erstellen: spart die Hälfte der Kosten, wenn ein Bild genügt.
  async function zweite() {
    const a = akt, auftrag = anfragen.get(a);
    if (!auftrag || stage.classList.contains('busy')) return;
    if (!lupe.hidden) lupeZu();
    const mine = ++run;
    ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), 200000);
    zweiKnopf.hidden = cart.hidden = true;
    message('');
    setBusy(true);
    let error = null;
    try {
      const r = await fetch(API + '/api/interior', { method: 'POST', signal: ctrl.signal, headers: kopf({ 'Content-Type': 'application/json' }), body: JSON.stringify({ ...auftrag, bild: 1 }) });
      const j = await r.json().catch(() => ({}));
      zeigeLimit(j);
      const u = Array.isArray(j.urls) && j.urls[0];
      if (!r.ok || !u) error = j.error || 'failed';
      else {
        const p = new Image(); p.src = voll(u); await p.decode();
        a.urls.push(a.raum ? klein(p) : u);
        anfragen.delete(a);
        merken();
      }
    } catch (e) { error = 'failed'; }
    finally { clearTimeout(kill); if (mine === run) setBusy(false); if (error && error !== 'limit') pruefen(); }
    if (mine !== run) { if (!pop.hidden) leiste(); return; }
    zeige(a, error ? 0 : 1);
    if (error) message(error === 'limit' ? limitText() : ERRORS[error] || 'Die zweite Ansicht konnte nicht erstellt werden. Bitte versuchen Sie es noch einmal.', true);
  }

  // Herunterladen: gleicher Weg für Server-Bilder und Bilder im eigenen Raum.
  async function laden() {
    if (!akt) return;
    try {
      const b = await (await fetch(voll(akt.urls[nr]))).blob(), u = URL.createObjectURL(b), l = document.createElement('a');
      l.href = u; l.download = `Zaza-Woods-Tisch-KI-Bild-${nr + 1}.${b.type === 'image/png' ? 'png' : 'jpg'}`;
      document.body.append(l); l.click(); l.remove();
      setTimeout(() => URL.revokeObjectURL(u), 60000);
    } catch (e) { message('Das Bild konnte nicht heruntergeladen werden. Bitte versuchen Sie es noch einmal.', true); }
  }
  zweiKnopf.addEventListener('click', zweite);
  $('.interior-laden').addEventListener('click', laden);
  lupe.querySelector('.interior-laden').addEventListener('click', laden);
  stage.addEventListener('click', (e) => {
    const n = e.target.closest('.interior-nav');
    if (n) blaettern(n.classList.contains('l') ? -1 : 1); else if (akt) lupeAuf();
  });
  let wisch = null; // am Handy: seitlich wischen wechselt das Bild
  stage.addEventListener('touchstart', (e) => { wisch = e.touches.length === 1 ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  stage.addEventListener('touchend', (e) => {
    if (!wisch) return;
    const dx = e.changedTouches[0].clientX - wisch[0], dy = e.changedTouches[0].clientY - wisch[1];
    wisch = null;
    if (Math.abs(dx) > 45 && Math.abs(dx) > 2 * Math.abs(dy) && akt) { e.preventDefault(); blaettern(dx > 0 ? -1 : 1); }
  });
  lupe.querySelector('.interior-x').addEventListener('click', lupeZu);
  lupe.querySelector('.minus').addEventListener('click', () => zoom(z / 1.5));
  lupe.querySelector('.plus').addEventListener('click', () => zoom(z * 1.5));
  lupe.querySelector('.interior-nav.l').addEventListener('click', () => blaettern(-1));
  lupe.querySelector('.interior-nav.r').addEventListener('click', () => blaettern(1));
  lupe.addEventListener('wheel', (e) => { e.preventDefault(); zoom(z * Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY); }, { passive: false });
  lupe.addEventListener('pointerdown', (e) => {
    if (e.target.closest('button,.interior-werk')) return;
    lupe.setPointerCapture(e.pointerId);
    finger.set(e.pointerId, [e.clientX, e.clientY]);
    if (finger.size === 1) bewegt = 0;
    griff = null;
  });
  lupe.addEventListener('pointermove', (e) => {
    if (!finger.has(e.pointerId)) return;
    const alt = finger.get(e.pointerId);
    finger.set(e.pointerId, [e.clientX, e.clientY]);
    const p = [...finger.values()];
    if (p.length === 1) { bewegt += e.clientX - alt[0]; if (z > 1) { vx += e.clientX - alt[0]; vy += e.clientY - alt[1]; lage(); } return; }
    const weit = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]), m = [(p[0][0] + p[1][0]) / 2, (p[0][1] + p[1][1]) / 2];
    if (griff) { vx += m[0] - griff.m[0]; vy += m[1] - griff.m[1]; zoom(z * weit / griff.weit, m[0], m[1]); }
    griff = { weit, m }; bewegt = NaN;
  });
  const los = (e) => {
    if (!finger.delete(e.pointerId)) return;
    griff = null;
    if (finger.size || e.type === 'pointercancel' || Number.isNaN(bewegt)) return;
    if (z === 1 && Math.abs(bewegt) > 60) return blaettern(bewegt > 0 ? -1 : 1);
    if (Math.abs(bewegt) > 8) return;
    // Maus: ein Klick vergrößert oder verkleinert. Finger: Doppeltipp.
    if (e.pointerType === 'mouse' || e.timeStamp - tipp < 350) { tipp = 0; zoom(z > 1 ? 1 : 2.2, e.clientX, e.clientY); } else tipp = e.timeStamp;
  };
  lupe.addEventListener('pointerup', los);
  lupe.addEventListener('pointercancel', los);
  window.addEventListener('resize', () => { if (!lupe.hidden) lage(); });
  btn.addEventListener('click', open);
  go.addEventListener('click', generate);
  up.addEventListener('click', () => file.click());
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) loadRoom(f); });
  del.addEventListener('click', () => { room = null; reset(); up.focus(); });
  $('.interior-x').addEventListener('click', close);
  pop.addEventListener('click', (e) => { if (e.target === pop) close(); const s = e.target.closest('[data-style]'); if (s) pick(s.dataset.style); });
  document.addEventListener('keydown', (e) => {
    if (pop.hidden) return;
    if (e.key === 'Escape') return lupe.hidden ? close() : lupeZu();
    if (akt && !stage.classList.contains('busy') && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); return blaettern(e.key === 'ArrowLeft' ? -1 : 1); }
    if (!lupe.hidden && (e.key === '+' || e.key === '-')) return zoom(e.key === '+' ? z * 1.5 : z / 1.5);
    if (e.key !== 'Tab') return;
    const f = [...(lupe.hidden ? pop : lupe).querySelectorAll('button,a')].filter((x) => !x.disabled && x.offsetParent);
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
  cart.addEventListener('click', () => { close(); document.getElementById('btn-add-to-cart').click(); });
  pick(current);
}
