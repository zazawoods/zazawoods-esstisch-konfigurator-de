// ─── Schneller Start: JavaScript beim Serverstart bündeln ───────────────────
// Die Quelldateien in configurator/js bleiben, wie sie sind, und werden weiter
// direkt bearbeitet. Beim Start fasst esbuild app.js, three.js und alle Module
// zu einer verkleinerten Datei mit Prüfsumme im Namen zusammen. Vorteile:
//  • eine Datei vom eigenen Server statt rund zehn, teils vom fremden CDN
//  • sie darf für immer im Browser-Cache liegen; jede Änderung ergibt einen neuen Namen
// ?bundle=0 liefert zum Vergleich die Einzeldateien.
const { readFileSync } = require('fs');
const { createHash } = require('crypto');
const path = require('path');

const DIR = path.join(__dirname, 'configurator');
const FOREVER = 'public, max-age=31536000, immutable';

module.exports = function mountBundle(app) {
  let html, files = new Map();
  try {
    const t0 = Date.now();
    const out = require('esbuild').buildSync({
      entryPoints: [path.join(DIR, 'js', 'app.js')],
      bundle: true, format: 'esm', splitting: true, minify: true, write: false, metafile: true,
      target: 'es2020', legalComments: 'eof', charset: 'utf8',
      outdir: '/build', entryNames: '[name]-[hash]', chunkNames: '[name]-[hash]', logLevel: 'silent'
    });
    for (const f of out.outputFiles) files.set(path.basename(f.path), Buffer.from(f.contents));
    const metas = Object.entries(out.metafile.outputs);
    const [entryPath, entry] = metas.find(([, m]) => m.entryPoint && /app\.js$/.test(m.entryPoint));
    const js = [path.basename(entryPath), ...entry.imports.filter((i) => i.kind === 'import-statement').map((i) => path.basename(i.path))];

    const css = readFileSync(path.join(DIR, 'css', 'styles.css'));
    const cssName = `styles-${createHash('sha256').update(css).digest('hex').slice(0, 8)}.css`;
    files.set(cssName, css);

    const version = /BUILD_VERSION = '([\w-]+)'/.exec(readFileSync(path.join(DIR, 'js', 'config.js'), 'utf8'))[1];
    const swap = (s, re, to) => { if (!re.test(s)) throw new Error('Stelle fehlt in index.html: ' + re); return s.replace(re, () => to); };
    let s = readFileSync(path.join(DIR, 'index.html'), 'utf8');
    s = swap(s, /<script type="importmap">[\s\S]*?<\/script>/, js.map((f) => `<link rel="modulepreload" href="build/${f}">`).join('\n  ')
      + `\n  <meta name="zw-build" content="${version}">`
      + `\n  <link rel="preload" as="fetch" href="js/zw-products.json?v=${version}" crossorigin="anonymous">`);
    s = s.replace(/\s*<link rel="modulepreload" href="(?:https:\/\/cdn\.jsdelivr\.net|js\/)[^>]*>/g, '');
    s = s.replace(/\s*<link rel="preconnect" href="https:\/\/cdn\.jsdelivr\.net"[^>]*>/, '');
    // Der Decoder wird sofort gebraucht: preload statt prefetch, sonst lädt er doppelt.
    s = swap(s, /<link rel="prefetch" href="js\/draco\/draco_wasm_wrapper\.js"[^>]*>/, '<link rel="preload" href="js/draco/draco_wasm_wrapper.js" as="fetch" crossorigin="anonymous">');
    s = swap(s, /<link rel="prefetch" href="js\/draco\/draco_decoder\.wasm"[^>]*>/, '<link rel="preload" href="js/draco/draco_decoder.wasm" as="fetch" crossorigin="anonymous">');
    s = swap(s, /css\/styles\.css\?v=[\w-]+/, `build/${cssName}`);
    s = swap(s, /<script type="module" src="js\/app\.js\?v=[\w-]+"><\/script>/, `<script type="module" src="build/${js[0]}"></script>`);
    html = s;
    console.log(`[bundle] ${js.join(', ')} in ${Date.now() - t0} ms`);
  } catch (e) {
    console.error('[bundle] nicht möglich, liefere Einzeldateien:', e.message);
    return;
  }

  app.get('/configurator/build/:name', (req, res) => {
    const buf = files.get(req.params.name);
    // Alte Datei nach einem Deploy: nie zwischenspeichern
    if (!buf) return res.status(404).set('Cache-Control', 'no-store').end();
    res.setHeader('Content-Type', req.params.name.endsWith('.css') ? 'text/css; charset=utf-8' : 'text/javascript; charset=utf-8');
    res.setHeader('Cache-Control', FOREVER);
    res.send(buf);
  });
  app.get(['/', '/index.html', '/configurator', '/configurator/', '/configurator/index.html'], (req, res, next) => {
    if (req.query.bundle === '0') return next();
    res.setHeader('Cache-Control', 'no-cache, must-revalidate');
    res.type('html').send(html);
  });
};
