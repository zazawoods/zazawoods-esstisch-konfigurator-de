const express = require('express');
const compression = require('compression');
const { writeFile, readFile, mkdir } = require('fs/promises');
const { randomBytes } = require('crypto');
const { existsSync } = require('fs');
const path = require('path');

const app = express();

// Hide Express signature for less info-leak
app.disable('x-powered-by');

// Extra security hardening
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});

// Gzip/deflate compression for all responses. GLBs are Draco-compressed already
// (incompressible) — skip them so we don't burn CPU per request; everything
// else (HTML/CSS/JS/JSON/wasm) is compressed as usual.
app.use(compression({
  filter: (req, res) => {
    if (/\.(?:glb|usdz|png|jpe?g|webp|zip)(?:\?|$)/i.test(req.path)) return false;
    return compression.filter(req, res);
  }
}));
const PORT = process.env.PORT || 3000;
const TEMP_DIR = '/tmp/ar-models';

// CORS for API routes
app.use('/api', (req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.status(200).end();
  next();
});

// Client diagnostics (mobile black-screen hunt): phones beacon lifecycle
// events here; the last 500 land in an in-memory ring buffer, readable via
// GET /api/clientlog. Ephemeral by design (resets on deploy), no PII.
const CLIENT_LOG = [];
app.post('/api/clientlog', (req, res) => {
  let size = 0;
  const chunks = [];
  req.on('data', (c) => { size += c.length; if (size > 16384) { req.destroy(); return; } chunks.push(c); });
  req.on('end', () => {
    try {
      const msg = Buffer.concat(chunks).toString('utf8').slice(0, 8000);
      CLIENT_LOG.push({ at: new Date().toISOString(), msg });
      if (CLIENT_LOG.length > 500) CLIENT_LOG.splice(0, CLIENT_LOG.length - 500);
    } catch (e) { /* ignore */ }
    res.status(204).end();
  });
  req.on('error', () => { try { res.status(204).end(); } catch (e) {} });
});
app.get('/api/clientlog', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.json(CLIENT_LOG.slice(-300));
});

// Security & embedding headers for all other routes
app.use((req, res, next) => {
  if (!req.path.startsWith('/api')) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Security-Policy', "frame-ancestors 'self' https://zazawoods.de https://www.zazawoods.de https://zazawoods.nl https://www.zazawoods.nl https://zazawoods-esstisch-konfigurator-production.up.railway.app");
  }
  next();
});

// API: upload-glb
app.get('/api/upload-glb', async (req, res) => {
  const id = req.query.id;
  if (!id || !/^[a-f0-9]+$/.test(id)) {
    return res.status(400).json({ error: 'Invalid ID' });
  }
  try {
    const data = await readFile(`${TEMP_DIR}/${id}.glb`);
    res.setHeader('Content-Type', 'model/gltf-binary');
    res.setHeader('Content-Disposition', `inline; filename="table-${id}.glb"`);
    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.status(200).send(data);
  } catch {
    return res.status(404).json({ error: 'Model not found or expired' });
  }
});

app.post('/api/upload-glb', async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    const buffer = Buffer.concat(chunks);

    if (buffer.length < 100) {
      return res.status(400).json({ error: 'Empty or invalid GLB' });
    }
    if (buffer.length > 20 * 1024 * 1024) {
      return res.status(413).json({ error: 'File too large (max 20MB)' });
    }

    const id = randomBytes(8).toString('hex');

    if (!existsSync(TEMP_DIR)) {
      await mkdir(TEMP_DIR, { recursive: true });
    }

    await writeFile(`${TEMP_DIR}/${id}.glb`, buffer);

    const host = req.headers.host || 'localhost:3000';
    const protocol = req.headers['x-forwarded-proto'] || (host.includes('localhost') ? 'http' : 'https');
    const url = `${protocol}://${host}/api/upload-glb?id=${id}`;

    return res.status(200).json({ url, id });
  } catch (err) {
    console.error('Upload error:', err);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// API: upload-usdz (POST) — hosts the client-exported USDZ so iOS Quick Look
// can open it via a plain URL (blob:/rel=ar links don't launch Quick Look from
// inside the shop iframe).
app.post('/api/upload-usdz', async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    if (buffer.length < 1000) return res.status(400).json({ error: 'Empty or invalid USDZ' });
    if (buffer.length > 30 * 1024 * 1024) return res.status(413).json({ error: 'File too large (max 30MB)' });
    const id = randomBytes(8).toString('hex');
    if (!existsSync(TEMP_DIR)) await mkdir(TEMP_DIR, { recursive: true });
    await writeFile(`${TEMP_DIR}/${id}.usdz`, buffer);
    const host = req.headers.host || 'localhost:3000';
    const protocol = req.headers['x-forwarded-proto'] || (host.includes('localhost') ? 'http' : 'https');
    const url = `${protocol}://${host}/api/usdz/${id}.usdz`;
    return res.status(200).json({ url, id });
  } catch (err) {
    console.error('upload-usdz error:', err);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// Serve hosted USDZ with the exact MIME type Quick Look expects.
app.get('/api/usdz/:name', async (req, res) => {
  const name = req.params.name;
  if (!/^[a-f0-9]+\.usdz$/.test(name)) return res.status(400).json({ error: 'Invalid name' });
  try {
    const data = await readFile(`${TEMP_DIR}/${name}`);
    res.setHeader('Content-Type', 'model/vnd.usdz+zip');
    res.setHeader('Content-Disposition', `inline; filename="zazawoods-tisch.usdz"`);
    res.setHeader('Cache-Control', 'public, max-age=600');
    return res.status(200).send(data);
  } catch {
    return res.status(404).json({ error: 'Model not found or expired' });
  }
});

// API: upload-icon (POST) — persists rendered PNG icons to /tmp/icons/
app.post('/api/upload-icon', async (req, res) => {
  try {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const buffer = Buffer.concat(chunks);
    if (buffer.length < 100 || buffer.length > 2 * 1024 * 1024) {
      return res.status(400).json({ error: 'Invalid PNG size' });
    }
    const name = req.headers['x-icon-name'];
    if (!name || !/^[a-zA-Z0-9 _()äöüÄÖÜß,-]+\.png$/i.test(name)) {
      return res.status(400).json({ error: 'Invalid name header' });
    }
    const dir = '/tmp/icons';
    if (!existsSync(dir)) await mkdir(dir, { recursive: true });
    await writeFile(`${dir}/${name}`, buffer);
    return res.status(200).json({ ok: true, name, size: buffer.length });
  } catch (err) {
    console.error('upload-icon error:', err);
    return res.status(500).json({ error: 'Upload failed' });
  }
});

// API: get icon file
app.get('/api/icon/:name', async (req, res) => {
  try {
    const name = req.params.name;
    if (!/^[a-zA-Z0-9 _()äöüÄÖÜß,-]+\.png$/i.test(name)) {
      return res.status(400).json({ error: 'Invalid name' });
    }
    const data = await readFile(`/tmp/icons/${name}`);
    res.setHeader('Content-Type', 'image/png');
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).send(data);
  } catch {
    return res.status(404).json({ error: 'Icon not found' });
  }
});

// API: list icons
app.get('/api/icons', async (req, res) => {
  try {
    const { readdir } = require('fs/promises');
    const list = await readdir('/tmp/icons').catch(() => []);
    return res.status(200).json({ icons: list });
  } catch { return res.status(200).json({ icons: [] }); }
});

// ─── Live price sync ───────────────────────────────────────────────────────
// The configurator ships bundled prices in zw-products.json. Those can drift
// from Shopify whenever the owner edits a price. This endpoint mirrors the live
// storefront catalogue (/products.json) server-side into a variantId→price map,
// cached for LIVE_PRICE_TTL, so the configurator always shows the current shop
// price with NO redeploy. The client (shopify.js → app.js) overlays it onto the
// bundled prices; if this endpoint is ever unreachable the bundled prices are
// used unchanged (no regression).
//
// Automatic cart discounts (e.g. "HERBST-SPECIAL") are read from a throw-away
// Ajax cart (detectDiscountPctFromCart) — see /api/live-prices discountPct.
const SHOP_ORIGIN = process.env.SHOP_ORIGIN || 'https://zazawoods.de';
// Reference table products used to read the CURRENT storefront discount %. The
// theme renders a struck-through regular price + a sale price (its
// "offer-price-identifier"); we parse regular vs sale to recover the live % so
// the configurator can show the same "was → now" as the product pages. The
// automatic discount applies to TABLE collections only (not leg/edge addons),
// so only the base-table line is discounted — matching the shop & checkout.
const REF_PRODUCT_HANDLES = (process.env.REF_PRODUCT_HANDLES ||
  'rechteckiger-esstisch-milano-aus-massiver-eichenholz-mit-baumstammkanten,bootsform-esstisch-sergio-aus-massivem-eichenholz,ovaler-esstisch-danilo-aus-massiver-eichenholz-mit-schweizer-kante'
).split(',').map(s => s.trim()).filter(Boolean);
const LIVE_PRICE_TTL = 60 * 1000; // 1 minute on demand; also refreshed in the background (refreshLivePrices)
let _livePriceCache = { at: 0, data: null, updatedAt: null, discountPct: 0 };

// Fetch JSON with global fetch (Node ≥18) or a plain https fallback.
function fetchJSON(url) {
  if (typeof fetch === 'function') {
    return fetch(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'zw-configurator-pricesync/1.0' } })
      .then(r => (r.ok ? r.json() : null));
  }
  return new Promise((resolve) => {
    try {
      const https = require('https');
      https.get(url, { headers: { 'Accept': 'application/json', 'User-Agent': 'zw-configurator-pricesync/1.0' } }, (r) => {
        if (r.statusCode !== 200) { r.resume(); return resolve(null); }
        let buf = '';
        r.setEncoding('utf8');
        r.on('data', (c) => { buf += c; if (buf.length > 12 * 1024 * 1024) r.destroy(); });
        r.on('end', () => { try { resolve(JSON.parse(buf)); } catch (e) { resolve(null); } });
      }).on('error', () => resolve(null));
    } catch (e) { resolve(null); }
  });
}

// Fetch a URL as text (for parsing the rendered product page).
function fetchText(url) {
  if (typeof fetch === 'function') {
    return fetch(url, { headers: { 'Accept': 'text/html', 'User-Agent': 'zw-configurator-pricesync/1.0' } })
      .then(r => (r.ok ? r.text() : null));
  }
  return new Promise((resolve) => {
    try {
      const https = require('https');
      https.get(url, { headers: { 'Accept': 'text/html', 'User-Agent': 'zw-configurator-pricesync/1.0' } }, (r) => {
        if (r.statusCode !== 200) { r.resume(); return resolve(null); }
        let buf = '';
        r.setEncoding('utf8');
        r.on('data', (c) => { buf += c; if (buf.length > 8 * 1024 * 1024) r.destroy(); });
        r.on('end', () => resolve(buf));
      }).on('error', () => resolve(null));
    } catch (e) { resolve(null); }
  });
}

// Read the CURRENT automatic discount the shop really applies, by putting a
// reference table into a throw-away cart (Shopify Ajax API, cookie-scoped —
// touches no customer) and reading the discount allocation from /cart.js.
// This is exactly what the checkout charges, independent of how the theme
// renders prices, so the configurator can never show a promo the shop no
// longer gives (or miss one it does). Returns null when the check fails.
async function detectDiscountPctFromCart() {
  if (typeof fetch !== 'function') return null;
  const UA = 'zw-configurator-pricesync/1.0';
  // Reference variant: first variant of the first reachable reference product.
  let variantId = null;
  for (const handle of REF_PRODUCT_HANDLES) {
    const p = await fetchJSON(`${SHOP_ORIGIN}/products/${handle}.js`).catch(() => null);
    const v = p && p.variants && p.variants.find(x => x.available) || (p && p.variants && p.variants[0]);
    if (v && v.id) { variantId = v.id; break; }
  }
  if (!variantId) return null;
  const cookieJar = {};
  const absorb = (res) => {
    let list = [];
    try { list = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : []; } catch (e) {}
    if (!list.length) { const raw = res.headers.get('set-cookie'); if (raw) list = raw.split(/,(?=\s*[A-Za-z0-9_-]+=)/); }
    list.forEach((c) => { const m = /^\s*([^=;]+)=([^;]*)/.exec(c); if (m) cookieJar[m[1]] = m[2]; });
  };
  const cookieHeader = () => Object.entries(cookieJar).map(([k, v]) => `${k}=${v}`).join('; ');
  try {
    const add = await fetch(`${SHOP_ORIGIN}/cart/add.js`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', 'User-Agent': UA },
      body: JSON.stringify({ items: [{ id: variantId, quantity: 1 }] })
    });
    absorb(add);
    if (!add.ok) return null;
    const cartRes = await fetch(`${SHOP_ORIGIN}/cart.js`, { headers: { 'Accept': 'application/json', 'User-Agent': UA, 'Cookie': cookieHeader() } });
    absorb(cartRes);
    if (!cartRes.ok) return null;
    const cart = await cartRes.json();
    const item = cart && cart.items && cart.items.find(i => i.variant_id === variantId || i.id === variantId);
    // Tidy up the throw-away cart (best effort).
    fetch(`${SHOP_ORIGIN}/cart/clear.js`, { method: 'POST', headers: { 'User-Agent': UA, 'Cookie': cookieHeader() } }).catch(() => {});
    if (!item) return null;
    const orig = Number(item.original_line_price != null ? item.original_line_price : item.line_price);
    const fin = Number(item.final_line_price != null ? item.final_line_price : item.line_price);
    if (!(orig > 0) || !(fin >= 0)) return null;
    const pct = Math.round((1 - fin / orig) * 10000) / 10000;
    return pct > 0 && pct < 1 ? pct : 0;
  } catch (e) { return null; }
}

// Read the current storefront discount fraction (0–1) by comparing the theme's
// struck-through regular price and its sale price on a reference table page.
// Returns 0 when no sale is shown (promo off) or nothing could be parsed.
// NOTE: this is only the FALLBACK — the theme's "offer" display is a manual
// setting and can be out of sync with the real automatic discount (2026-10-01:
// promo expired on 30.09 but the theme kept showing -10 %). The cart check
// above is the source of truth.
async function detectDiscountPctFromPage() {
  const numAt = (s) => {
    const m = s && s.match(/([0-9][0-9.]*),([0-9]{2})/);
    return m ? parseFloat(m[1].replace(/\./g, '') + '.' + m[2]) : null;
  };
  for (const handle of REF_PRODUCT_HANDLES) {
    let html = null;
    try { html = await fetchText(`${SHOP_ORIGIN}/products/${handle}`); } catch (e) { continue; }
    if (!html) continue;
    const regM = html.match(/price-item--regular[^>]*>[\s\S]{0,60}/);
    const saleM = html.match(/price-item--sale[^>]*>[\s\S]{0,60}/);
    const reg = regM ? numAt(regM[0]) : null;
    const sale = saleM ? numAt(saleM[0]) : null;
    if (reg && sale && sale < reg) return Math.round((1 - sale / reg) * 10000) / 10000;
    if (reg && sale && sale >= reg) return 0; // page parsed, but no discount
  }
  return 0;
}

// Live discount: real cart first, theme markup only as fallback.
async function detectDiscountPct() {
  const fromCart = await detectDiscountPctFromCart();
  if (fromCart !== null) return fromCart;
  return detectDiscountPctFromPage();
}

async function buildLivePriceMap() {
  const out = {};
  for (let page = 1; page <= 6; page++) {
    let json = null;
    try { json = await fetchJSON(`${SHOP_ORIGIN}/products.json?limit=250&page=${page}`); }
    catch (e) { break; }
    const products = (json && json.products) || [];
    if (!products.length) break;
    for (const p of products) {
      for (const v of (p.variants || [])) {
        const cents = Math.round(parseFloat(v.price) * 100);
        if (!Number.isFinite(cents) || cents <= 0) continue;
        const cmp = v.compare_at_price ? Math.round(parseFloat(v.compare_at_price) * 100) : null;
        out[String(v.id)] = (cmp && cmp > cents) ? { p: cents, c: cmp } : { p: cents };
      }
    }
    if (products.length < 250) break;
  }
  return out;
}

// ─── Automatic, robust refresh (2026-10-18) ────────────────────────────────
// The owner switches automatic discounts on/off in Shopify without touching
// this app, so the cache must follow the shop by itself:
//  • refreshed in the background every minute (plus on demand when stale),
//  • the cart check gets 3 attempts; a transient failure (rate limit, bot
//    check, network hiccup) is NOT turned into "no discount" — the last known
//    value is kept until the next successful read,
//  • every change is logged ([live-prices] …) so it can be traced in Railway.
let _refreshing = null;
async function detectDiscountPctRobust() {
  for (let attempt = 1; attempt <= 3; attempt++) {
    let v = null;
    try { v = await detectDiscountPctFromCart(); } catch (e) { v = null; }
    if (v !== null) return v;
    await new Promise((r) => setTimeout(r, 1500 * attempt));
  }
  return null;
}
async function refreshLivePrices(reason) {
  if (_refreshing) return _refreshing;
  _refreshing = (async () => {
    const prev = _livePriceCache;
    let data = null;
    try { data = await buildLivePriceMap(); } catch (e) { data = null; }
    let discountPct = await detectDiscountPctRobust();
    let source = 'cart';
    if (discountPct === null) {
      if (prev.data) { discountPct = prev.discountPct || 0; source = 'kept-previous'; }
      else { try { discountPct = await detectDiscountPctFromPage(); } catch (e) { discountPct = 0; } source = 'page-fallback'; }
    }
    if (data && Object.keys(data).length) {
      _livePriceCache = { at: Date.now(), data, updatedAt: new Date().toISOString(), discountPct };
    } else if (prev.data) {
      _livePriceCache = { at: Date.now(), data: prev.data, updatedAt: new Date().toISOString(), discountPct };
    }
    if (source !== 'cart' || (prev.discountPct || 0) !== discountPct || !prev.data) {
      console.log(`[live-prices] ${reason}: discount ${discountPct} (${source}), variants ${data ? Object.keys(data).length : 'unchanged'}`);
    }
  })().catch(() => {}).finally(() => { _refreshing = null; });
  return _refreshing;
}
// Warm up at boot and keep fresh in the background.
refreshLivePrices('boot');
const _liveTimer = setInterval(() => refreshLivePrices('timer'), 60 * 1000);
if (_liveTimer.unref) _liveTimer.unref();

app.get('/api/live-prices', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const now = Date.now();
  const stale = !_livePriceCache.data || (now - _livePriceCache.at) > LIVE_PRICE_TTL;
  if (stale || req.query.force === '1') await refreshLivePrices(req.query.force === '1' ? 'force' : 'request');
  if (!_livePriceCache.data) return res.status(200).json({ updatedAt: null, prices: {}, discountPct: 0 });
  return res.status(200).json({
    updatedAt: _livePriceCache.updatedAt,
    prices: _livePriceCache.data,
    discountPct: _livePriceCache.discountPct || 0
  });
});

// Interieur-Ansicht (Testversion, siehe interior/index.js)
require('./interior')(app);

// Serve static files from /configurator (HTML/CSS/JS: no-cache, must revalidate every request).
// Mounted at BOTH "/" and "/configurator": index.html has <base href="/configurator/">, so the
// app requests /configurator/css/..., /configurator/js/..., while /ar.html & friends live at root.
const configuratorStatic = express.static(path.join(__dirname, 'configurator'), {
  etag: true,
  setHeaders: (res, filePath) => {
    if (/\.(?:html?|css|js|mjs|json)$/i.test(filePath)) {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    } else {
      // textures/swatches/images/wasm: URLs carry ?v=BUILD_VERSION, safe to cache long
      res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    }
  }
});
app.use(configuratorStatic);
app.use('/configurator', configuratorStatic);

// Serve the 3D models (the only root-level folder the app references:
// config.js → `../glb files tables and legs/...`). Deliberately NOT the whole
// repo root any more — that exposed server.js, package.json, CSVs, HANDOFF docs
// and source zips publicly. GLB URLs carry ?v=BUILD_VERSION → cache 1 year.
app.use('/glb%20files%20tables%20and%20legs', express.static(path.join(__dirname, 'glb files tables and legs'), {
  etag: true,
  index: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}));
app.use('/glb files tables and legs', express.static(path.join(__dirname, 'glb files tables and legs'), {
  etag: true,
  index: false,
  setHeaders: (res) => {
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  }
}));

// Rewrite: root serves configurator index
app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, 'configurator', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`Zaza Woods Esstisch-Konfigurator running on port ${PORT}`);
});
