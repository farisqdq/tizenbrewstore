const { put } = require('@vercel/blob');

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  if (String(body.pin || '') !== String(process.env.APPS_PIN || '')) return res.status(401).json({ error: 'Wrong PIN' });
  const m = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(body.data || ''));
  if (!m) return res.status(400).json({ error: 'Not a picture' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 3.5 * 1024 * 1024) return res.status(413).json({ error: 'Picture too big' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const r = await put('img/' + Date.now() + '.' + ext, buf, { access: 'public', addRandomSuffix: true, contentType: 'image/' + m[1] });
  return res.status(200).json({ url: r.url });
};
