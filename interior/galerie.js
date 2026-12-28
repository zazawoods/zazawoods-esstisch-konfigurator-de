(function () {
  const $ = (s) => document.querySelector(s);
  // ── Sprache: Englisch als Standard, eigene Wahl bleibt in diesem Browser ──
  const TX = window.ZW_TEXTE;
  let sprache = 'en';
  try { const g = localStorage.getItem('zw-fotos-sprache'); if (Object.prototype.hasOwnProperty.call(TX, g)) sprache = g; } catch (e) { /* ohne Speicher: Englisch */ }
  const t = (k, werte) => String(TX[sprache][k]).replace(/\{(\w)\}/g, (_, n) => (werte || {})[n]);
  const rtl = () => !!TX[sprache]._rtl;
  // Lateinische Produktnamen und Maße im arabischen Satz isolieren, sonst springt die Reihenfolge.
  const iso = (x) => '\u2068' + x + '\u2069';
  const datum = (b, o) => new Intl.DateTimeFormat(TX[sprache]._locale, { timeZone: 'Europe/Berlin', ...o }).format(new Date(b.at));
  function tischText(b) {
    if (!b.form) return t('foto');
    const mass = b.breite ? `${b.laenge} × ${b.breite} cm` : `Ø ${b.laenge} cm`;
    return [TX[sprache].form[b.form], iso(mass), iso(b.farbe), TX[sprache].kante[b.kante]].filter(Boolean).join(' · ');
  }
  function beschriften() {
    document.documentElement.lang = sprache; document.documentElement.dir = rtl() ? 'rtl' : 'ltr';
    document.title = t('titel') + ' · Zaza Woods';
    document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); });
    document.querySelectorAll('[data-a]').forEach((e) => e.setAttribute('aria-label', t(e.dataset.a)));
    document.querySelectorAll('select.sprache').forEach((e) => { e.value = sprache; });
    $('#links').setAttribute('aria-label', t(rtl() ? 'nachher' : 'vorher')); $('#rechts').setAttribute('aria-label', t(rtl() ? 'vorher' : 'nachher'));
  }
  document.querySelectorAll('select.sprache').forEach((e) => {
    Object.keys(TX).forEach((k) => { const o = document.createElement('option'); o.value = k; o.textContent = TX[k]._name; o.lang = k; e.append(o); });
    e.addEventListener('change', () => {
      sprache = e.value; try { localStorage.setItem('zw-fotos-sprache', sprache); } catch (x) { /* egal */ }
      beschriften(); if (!$('#app').hidden) malen(); if (!$('#login').hidden && meldung) $('#msg').textContent = t(meldung);
    });
  });
  let meldung = '';

  let alle = [], filter = 'alle', zeigen = 90, frei = null, volume = true, offen = -1;
  const wahl = new Set();
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text) e.textContent = text; if (cls) e.className = cls; return e; };
  const post = (u, b) => fetch('/fotos/' + u, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b || {}) }).catch(() => ({ ok: false, status: 0 }));
  // Kalendertag in deutscher Zeit, damit der Zeitraum zu den angezeigten Uhrzeiten passt.
  const tagOf = (b) => b.at ? new Date(b.at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Berlin' }) : '';
  const wann = (b) => b.at ? datum(b, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) : '';
  const passend = () => alle.filter((b) => (filter === 'alle' || b.stern) && (!$('#von').value || tagOf(b) >= $('#von').value) && (!$('#bis').value || tagOf(b) <= $('#bis').value));

  // ── Anmeldung und Laden ──
  function login(k) { meldung = k || ''; $('#app').hidden = $('#gross').hidden = true; $('#login').hidden = false; $('#msg').textContent = k ? t(k) : ''; $('#pw').value = ''; $($('#nutzer').value ? '#pw' : '#nutzer').focus(); }
  async function laden() {
    const r = await fetch('/fotos/liste').catch(() => null);
    if (!r) { $('#stand').textContent = t('offline'); return; }
    if (r.status === 503) return login('einrichten');
    if (r.status === 401) return login('');
    const j = await r.json();
    alle = j.bilder; frei = j.frei; volume = j.volume;
    [...wahl].forEach((n) => { if (!alle.some((b) => b.name === n)) wahl.delete(n); });
    $('#login').hidden = true; $('#app').hidden = false;
    malen();
  }
  $('#login').addEventListener('submit', async (e) => {
    e.preventDefault();
    const r = await post('login', { user: $('#nutzer').value, password: $('#pw').value });
    if (r.ok) { $('#pw').value = ''; return laden(); }
    login(!r.status ? 'offline' : r.status === 429 ? 'warten' : r.status === 503 ? 'einrichten' : 'falsch');
  });

  // ── Übersicht ──
  function malen() {
    const l = passend(), box = $('#liste'); box.textContent = '';
    const zeit = $('#von').value || $('#bis').value;
    $('#stand').textContent = [l.length === alle.length ? t('anzahl', { n: alle.length }) : t('anzahlVon', { n: l.length, m: alle.length }),
      frei ? t('frei', { g: new Intl.NumberFormat(TX[sprache]._locale, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(frei / 1e9) }) : ''].filter(Boolean).join(' · ');
    if (!l.length) { const p = el('p', t(!volume ? 'keinDisk' : alle.length ? 'nichts' : 'leer')); p.id = 'leer'; box.append(p); }
    let tag = null, gitter = null;
    l.slice(0, zeigen).forEach((b, i) => {
      if (tagOf(b) !== tag) {
        tag = tagOf(b);
        box.append(el('h2', b.at ? datum(b, { day: 'numeric', month: 'long', year: 'numeric' }) : t('ohneDatum')));
        gitter = el('div', '', 'gitter'); box.append(gitter);
      }
      gitter.append(karte(b, i));
    });
    $('#mehr').hidden = l.length <= zeigen;
    $('#zeitweg').hidden = !zeit;
    $('#alleladen').textContent = t(zeit ? 'zeitraumLaden' : filter === 'stern' ? 'favLaden' : 'alleLaden');
    $('#alleladen').disabled = $('#allewahl').disabled = !l.length;
    leiste();
  }
  function karte(b, i) {
    const k = el('div', '', 'foto' + (wahl.has(b.name) ? ' an' : '')), auf = el('button', '', 'auf'), img = el('img');
    img.loading = 'lazy'; img.decoding = 'async'; img.src = '/fotos/bild/' + b.name; img.alt = '';
    auf.setAttribute('aria-label', t('oeffnen') + ': ' + tischText(b)); auf.append(img); auf.addEventListener('click', () => zeige(i));
    const u = el('div', tischText(b), 'text');
    if (b.gestell) u.append(document.createElement('br'), iso(b.gestell));
    const h = el('button', '✓', 'haken'); h.setAttribute('aria-label', t('waehlen')); h.setAttribute('aria-pressed', String(wahl.has(b.name)));
    h.addEventListener('click', () => { const an = !wahl.has(b.name); if (an) wahl.add(b.name); else wahl.delete(b.name); k.classList.toggle('an', an); h.setAttribute('aria-pressed', String(an)); leiste(); });
    const s = el('button', '★', 'stern'); s.setAttribute('aria-label', t('favPlus')); s.setAttribute('aria-pressed', String(!!b.stern));
    s.addEventListener('click', async () => { if (await stern(b)) { s.setAttribute('aria-pressed', String(b.stern)); if (filter === 'stern') malen(); } });
    k.append(auf, u, h, s); return k;
  }
  async function stern(b) { const r = await post('stern/' + b.name, { stern: !b.stern }); if (r.ok) b.stern = !b.stern; return r.ok; }
  function leiste() { $('#leiste').hidden = !wahl.size; $('#anzahl').textContent = t('gewaehlt', { n: wahl.size }); ruhe(); }

  // ── Herunterladen: ein Bild direkt, mehrere als ZIP ──
  function lade(namen) {
    if (namen.length === 1) { const a = el('a'); a.href = '/fotos/bild/' + namen[0] + '?laden=1'; a.download = ''; document.body.append(a); a.click(); a.remove(); return; }
    $('#zip input').value = namen.join(','); $('#zip').submit();
  }
  $('#alleladen').addEventListener('click', () => lade(passend().map((b) => b.name)));
  $('#wahlladen').addEventListener('click', () => lade([...wahl]));
  $('#allewahl').addEventListener('click', () => { passend().forEach((b) => wahl.add(b.name)); malen(); });
  $('#wahlaus').addEventListener('click', () => { wahl.clear(); malen(); });

  // Löschen braucht einen zweiten Klick innerhalb von 4 Sekunden.
  let sicher = 0;
  function ruhe() { clearTimeout(sicher); sicher = 0; const x = $('#wahlweg'); x.classList.remove('rot'); x.textContent = t('loeschen'); x.disabled = false; }
  $('#wahlweg').addEventListener('click', async () => {
    const x = $('#wahlweg');
    if (!sicher) { x.textContent = t('sicher', { n: wahl.size }); x.classList.add('rot'); sicher = setTimeout(ruhe, 4000); return; }
    clearTimeout(sicher); x.disabled = true;
    for (const n of [...wahl]) { const r = await post('loeschen/' + n); if (r.ok) { alle = alle.filter((b) => b.name !== n); wahl.delete(n); } }
    malen();
  });
  document.querySelectorAll('[data-f]').forEach((b) => b.addEventListener('click', () => {
    filter = b.dataset.f; zeigen = 90;
    document.querySelectorAll('[data-f]').forEach((y) => y.setAttribute('aria-pressed', String(y === b)));
    malen();
  }));
  ['#von', '#bis'].forEach((s) => $(s).addEventListener('change', () => { zeigen = 90; malen(); }));
  $('#zeitweg').addEventListener('click', () => { $('#von').value = $('#bis').value = ''; malen(); });
  $('#neu').addEventListener('click', laden);
  $('#mehr').addEventListener('click', () => { zeigen += 90; malen(); });
  $('#raus').addEventListener('click', async () => { await post('logout'); alle = []; wahl.clear(); login(''); });

  // ── Großansicht mit Zoom ──
  const fl = $('#flaeche'), gi = $('#flaeche img');
  let z = 1, x = 0, y = 0; const finger = new Map(); let abstand = 0, bewegt = false;
  function setze() {
    const w = fl.clientWidth, h = fl.clientHeight;
    x = Math.min(0, Math.max(w - w * z, x)); y = Math.min(0, Math.max(h - h * z, y));
    gi.style.transform = `translate(${x}px,${y}px) scale(${z})`;
    fl.classList.toggle('nah', z > 1); $('#zoom').textContent = Math.round(z * 100) + ' %';
    $('#minus').disabled = z <= 1; $('#plus').disabled = z >= 6;
  }
  function zoom(auf, px, py) {
    const n = Math.min(6, Math.max(1, auf)); if (px === undefined) { px = fl.clientWidth / 2; py = fl.clientHeight / 2; }
    x = px - (px - x) * n / z; y = py - (py - y) * n / z; z = n; setze();
  }
  const pos = (e) => { const r = fl.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  function zeige(i) {
    const l = passend(); if (i < 0 || i >= l.length) return;
    const b = l[i]; offen = i; z = 1; x = y = 0;
    gi.src = '/fotos/bild/' + b.name; gi.alt = tischText(b);
    const k = $('#titel'); k.textContent = [tischText(b), b.gestell && iso(b.gestell)].filter(Boolean).join(' · ');
    k.append(el('small', [wann(b), TX[sprache].stil[b.stil], t('position', { i: i + 1, n: l.length })].filter(Boolean).join(' · ')));
    $('#gstern').textContent = b.stern ? '★ ' + t('favDrin') : '☆ ' + t('favPlus');
    $('#links').disabled = !l[i + schritt(-1)]; $('#rechts').disabled = !l[i + schritt(1)];
    $('#gross').hidden = false; document.body.style.overflow = 'hidden'; setze();
  }
  // Rechts-nach-links: Das nächste Foto liegt links.
  const schritt = (n) => (rtl() ? -n : n);
  function zu() { $('#gross').hidden = true; document.body.style.overflow = ''; malen(); }
  $('#gzu').addEventListener('click', zu);
  $('#links').addEventListener('click', () => zeige(offen + schritt(-1)));
  $('#rechts').addEventListener('click', () => zeige(offen + schritt(1)));
  $('#plus').addEventListener('click', () => zoom(z * 1.5)); $('#minus').addEventListener('click', () => zoom(z / 1.5));
  $('#gladen').addEventListener('click', () => lade([passend()[offen].name]));
  $('#gstern').addEventListener('click', async () => { const b = passend()[offen]; if (await stern(b)) { $('#gstern').textContent = b.stern ? '★ ' + t('favDrin') : '☆ ' + t('favPlus'); if (filter === 'stern') zu(); } });
  fl.addEventListener('wheel', (e) => { e.preventDefault(); zoom(z * Math.exp(-e.deltaY * 0.002), ...pos(e)); }, { passive: false });
  fl.addEventListener('pointerdown', (e) => { finger.set(e.pointerId, pos(e)); fl.setPointerCapture(e.pointerId); if (finger.size === 1) bewegt = false; abstand = 0; });
  fl.addEventListener('pointermove', (e) => {
    const alt = finger.get(e.pointerId); if (!alt) return;
    const neu = pos(e);
    if (Math.hypot(neu[0] - alt[0], neu[1] - alt[1]) > 2 || bewegt) {
      bewegt = true; finger.set(e.pointerId, neu);
      if (finger.size === 2) {
        const [a, b] = [...finger.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
        if (abstand) zoom(z * d / abstand, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); abstand = d;
      } else if (z > 1) { x += neu[0] - alt[0]; y += neu[1] - alt[1]; setze(); }
      else wisch += neu[0] - alt[0];
    }
  });
  let wisch = 0;
  function los(e) {
    if (!finger.delete(e.pointerId)) return; abstand = 0; if (finger.size) return;
    if (!bewegt && e.type === 'pointerup') { if (z > 1) { z = 1; x = y = 0; setze(); } else zoom(2.5, ...pos(e)); }
    else if (z === 1 && Math.abs(wisch) > 60) zeige(offen + schritt(wisch < 0 ? 1 : -1));
    wisch = 0;
  }
  fl.addEventListener('pointerup', los); fl.addEventListener('pointercancel', los);
  window.addEventListener('resize', () => { if (!$('#gross').hidden) setze(); });
  document.addEventListener('keydown', (e) => {
    if ($('#gross').hidden) return;
    if (e.key === 'Escape') zu(); else if (e.key === 'ArrowLeft') zeige(offen + schritt(-1)); else if (e.key === 'ArrowRight') zeige(offen + schritt(1));
    else if (e.key === '+' || e.key === '=') zoom(z * 1.5); else if (e.key === '-') zoom(z / 1.5);
  });
  beschriften();
  laden();
})();
