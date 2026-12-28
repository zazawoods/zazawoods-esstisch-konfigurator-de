// Interieur-Ansicht: Button + Dialog. Wird von app.js geladen.
import * as THREE from 'three';

const STYLES = [['skandi', 'Skandinavisch'], ['modern', 'Modern'], ['loft', 'Industrial Loft'], ['landhaus', 'Landhaus']];
const ERRORS = {
  no_key: 'Die Interieur-Ansicht ist gerade nicht verfügbar. Bitte versuchen Sie es später noch einmal.',
  busy: 'Es werden gerade schon mehrere Bilder für Sie erstellt. Bitte warten Sie einen Moment.',
  daily_limit: 'Heute wurden bereits sehr viele Bilder erstellt. Bitte versuchen Sie es morgen wieder.',
  room: 'Dieses Foto konnte nicht verwendet werden. Bitte wählen Sie ein anderes Foto (JPG oder PNG).',
  unsupported: 'Für diese Kombination ist die Interieur-Ansicht noch nicht verfügbar.'
};
const WAIT = ['Ihr Tisch wird vorbereitet…', 'Der Raum wird eingerichtet…', 'Licht und Schatten werden gesetzt…', 'Gleich ist Ihr Bild fertig…'];

const CSS = `
.interior-btn{position:absolute;top:24px;left:50%;transform:translateX(-50%);height:44px;padding:0 20px;border-radius:22px;border:1px solid var(--color-border);background:var(--color-white);color:var(--color-text);font-family:inherit;font-size:14px;font-weight:500;display:flex;align-items:center;gap:8px;cursor:pointer;box-shadow:var(--shadow-sm);white-space:nowrap;z-index:5}
.interior-btn:hover{background:var(--color-text);color:var(--color-white)}
.interior-pop[hidden]{display:none}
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
@media(max-width:900px){.interior-wide{display:none}.interior-narrow{display:inline}.interior-btn{top:14px;height:35px;padding:0 13px;font-size:12px}.interior-box{padding:16px}.interior-row button,.interior-row a{flex:1 1 40%;padding:0 10px}}
@media(max-width:400px){.interior-btn{left:calc(50% + 18px)}}
@media(max-width:345px){.interior-btn{padding:0 10px}.interior-btn svg{display:none}}
@media(min-width:901px) and (max-height:820px){.interior-stage{max-height:46vh}}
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
      <div class="interior-stage"><img alt=""><div class="interior-wait"><div class="mini-spinner"></div><span role="status"></span></div><span class="interior-tag" hidden></span></div>
      <p class="interior-note" aria-live="polite"></p>
      <p class="interior-limit"></p>
      <div class="interior-row"><button type="button" class="interior-up"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true" style="margin-right:8px"><path d="M12 16V4M7 9l5-5 5 5"/><path d="M4 16v4h16v-4"/></svg><span>Foto vom eigenen Raum hochladen</span></button><button type="button" class="interior-del" hidden>Foto entfernen</button><input type="file" class="interior-file" accept="image/*" aria-label="Foto vom eigenen Raum" hidden></div>
      <p class="interior-or">oder Wohnstil wählen:</p>
      <div class="interior-row interior-styles" role="group" aria-label="Wohnstil">${STYLES.map(([id, n]) => `<button type="button" data-style="${id}">${n}</button>`).join('')}</div>
      <div class="interior-row"><button type="button" class="main interior-go">Bild erstellen</button><button type="button" class="interior-cart" hidden>In den Warenkorb</button></div>
    </div>`;
  document.body.append(pop);

  const $ = (s) => pop.querySelector(s);
  const stage = $('.interior-stage'), img = $('.interior-stage img'), note = $('.interior-note'), go = $('.interior-go');
  const cart = $('.interior-cart'), tag = $('.interior-tag'), wait = $('.interior-wait span');
  const up = $('.interior-up'), del = $('.interior-del'), file = $('.interior-file');
  let room = null; // { url, ratio } – Foto bleibt nur in dieser geöffneten Seite
  let current = 'modern', snap = null, model = null, config = null, run = 0, ctrl = null, timer = null;
  // Tageslimit: Zufallsnummer für dieses Gerät, enthält nichts über den Kunden.
  let quota = { limit: 5, rest: null, reset: null }, geraet = '';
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
    return ` Neue Bilder sind ${d.toDateString() === new Date().toDateString() ? 'heute' : 'morgen'} ab ${uhr} Uhr möglich.`;
  }
  const limitText = () => `Sie haben das Limit von ${quota.limit} Bildern pro Tag erreicht. Es wird 24 Stunden nach Ihrem ersten Bild zurückgesetzt.${wannFrei()}`;
  function zeigeLimit(j) {
    if (j && typeof j.limit === 'number') quota = { limit: j.limit, rest: j.rest, reset: j.reset };
    const p = $('.interior-limit');
    p.hidden = !quota.limit;
    p.textContent = `Maximal ${quota.limit} Bilder pro Tag und Gerät.` + (gesperrt() ? ` Tageslimit erreicht.${wannFrei()}` : quota.rest !== null && quota.rest < quota.limit ? ` Noch ${quota.rest} übrig.` : '');
    go.disabled = stage.classList.contains('busy') || gesperrt();
  }
  const shown = {}; // Stil → nächste Bildvariante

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
    pop.querySelectorAll('[data-style],.interior-up,.interior-del').forEach((b) => { b.disabled = on; });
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
    stage.classList.toggle('room', !!room);
    stage.style.aspectRatio = room ? String(room.ratio) : '';
    cart.hidden = tag.hidden = true;
    // Eigenes Foto und Wohnstil schließen sich aus.
    $('.interior-styles').hidden = $('.interior-or').hidden = !!room;
    del.hidden = !room;
    up.querySelector('span').textContent = room ? 'Anderes Foto wählen' : handy() ? 'Foto vom eigenen Raum machen' : 'Foto vom eigenen Raum hochladen';
    go.textContent = room ? 'Tisch in meinen Raum stellen' : 'Bild erstellen';
    message(room
      ? 'Ihr Foto wird zum Erstellen des Bildes an Google übermittelt und von uns nicht gespeichert. Bitte keine Fotos mit Personen verwenden.'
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
    Object.keys(shown).forEach((k) => delete shown[k]);
    $('.interior-sum').textContent = cfg.getConfigSummaryText().join(' · ');
    reset();
    pop.hidden = false;
    go.focus();
    zeigeLimit();
    try { // Reststand holen, damit ein erreichtes Limit sofort sichtbar ist
      const r = await fetch('/api/interior/status', { headers: kopf() });
      zeigeLimit(await r.json());
      if (gesperrt() && !stage.classList.contains('busy')) message(limitText(), true);
    } catch (e) { /* der Server prüft ohnehin beim Erstellen */ }
  }
  function close() { run++; if (ctrl) ctrl.abort(); setBusy(false); pop.hidden = true; btn.focus(); }

  async function generate() {
    const mine = ++run, styleId = current;
    eigeneNummer();
    const vorher = { cart: cart.hidden, tag: tag.hidden };
    ctrl = new AbortController();
    const kill = setTimeout(() => ctrl.abort(), 200000);
    cart.hidden = tag.hidden = true;
    message('');
    setBusy(true);
    let error = null;
    try {
      const variant = (shown[styleId] || 0) % 5;
      const r = await fetch('/api/interior', {
        method: 'POST', signal: ctrl.signal, headers: kopf({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ config: { ...config, style: styleId }, snapshot: model, variant, room: room ? room.url : undefined })
      });
      const j = await r.json().catch(() => ({}));
      zeigeLimit(j);
      if (!r.ok || !j.url) error = j.error || 'failed';
      else {
        const pre = new Image();
        pre.src = j.url;
        await pre.decode();
        if (mine !== run) return;
        img.src = j.url; img.alt = room ? 'KI-Visualisierung Ihres Tisches in Ihrem Raum' : 'KI-Visualisierung Ihres Tisches in einem Wohnraum';
        if (room) stage.style.aspectRatio = String(pre.naturalWidth / pre.naturalHeight);
        if (!room) shown[styleId] = variant + 1;
        cart.hidden = tag.hidden = false;
        tag.textContent = j.demo ? 'Beispielbild (Test)' : 'KI-Visualisierung';
        go.textContent = 'Neues Bild erstellen';
        message('KI-Visualisierung: Farbe, Maserung, Größe und Details können vom echten Tisch abweichen. Maßgeblich ist Ihre Konfiguration.');
      }
    } catch (e) { error = 'failed'; }
    finally { clearTimeout(kill); if (mine === run) setBusy(false); }
    // Limit erreicht: letztes Bild stehen lassen, nur den Hinweis zeigen.
    if (mine === run && error === 'limit') { cart.hidden = vorher.cart; tag.hidden = vorher.tag; message(limitText(), true); }
    else if (mine === run && error) { reset(); message(ERRORS[error] || 'Das Bild konnte nicht erstellt werden. Bitte versuchen Sie es noch einmal.', true); }
  }

  // Kein Herunterladen: weder Knopf noch Rechtsklick, Ziehen oder langes Drücken.
  ['contextmenu', 'dragstart'].forEach((ev) => stage.addEventListener(ev, (e) => e.preventDefault()));
  btn.addEventListener('click', open);
  go.addEventListener('click', generate);
  up.addEventListener('click', () => file.click());
  file.addEventListener('change', () => { const f = file.files[0]; file.value = ''; if (f) loadRoom(f); });
  del.addEventListener('click', () => { room = null; reset(); up.focus(); });
  $('.interior-x').addEventListener('click', close);
  pop.addEventListener('click', (e) => { if (e.target === pop) close(); const s = e.target.closest('[data-style]'); if (s) pick(s.dataset.style); });
  document.addEventListener('keydown', (e) => {
    if (pop.hidden) return;
    if (e.key === 'Escape') return close();
    if (e.key !== 'Tab') return;
    const f = [...pop.querySelectorAll('button,a')].filter((x) => !x.disabled && x.offsetParent);
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  });
  cart.addEventListener('click', () => { close(); document.getElementById('btn-add-to-cart').click(); });
  pick(current);
}
