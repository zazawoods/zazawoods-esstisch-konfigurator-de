// NUR TEST-ZWEIG, vorübergehend: Fotoserie für die Firma erstellen. Zugang nur mit geheimem Schlüssel.
const express = require('express'), { createHash, timingSafeEqual } = require('crypto');
const HASH = Buffer.from('f11bef2d2b5f878ec53afcd04a14e6c371a6f4a53183e8025321e2fd2ae0027d', 'hex');
module.exports = (app, findImage, verbrauch, gesund) => app.get('/api/studio', (q, s) => s.json({ verbrauch, ...gesund.stand(), probe: gesund.probe() })) && app.post('/api/studio', (q, s, n) => (timingSafeEqual(createHash('sha256').update(String(q.headers['x-studio'] || '')).digest(), HASH) ? n() : s.status(404).end()), express.json({ limit: '8mb' }), async (q, s) => {
  try {
    const r = await fetch('https://generativelanguage.googleapis.com/v1beta/interactions', { method: 'POST', signal: AbortSignal.timeout(240000), headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GEMINI_API_KEY },
      body: JSON.stringify({ model: 'gemini-nano-banana-3', input: [{ type: 'text', text: String(q.body.prompt) }, { type: 'image', mime_type: 'image/jpeg', data: String(q.body.image) }], generation_config: { thinking_level: 'high' }, response_format: { type: 'image', aspect_ratio: '16:9', image_size: '2K' } }) });
    const t = await r.text(); if (!r.ok) return s.status(502).send(t.slice(0, 400));
    const h = findImage(JSON.parse(t)); if (!h) return s.status(502).send('kein Bild'); s.type(h.mime_type || 'image/jpeg').send(Buffer.from(h.data, 'base64'));
  } catch (e) { s.status(502).send(e.message); }
});
