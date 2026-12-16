const { put, list, del } = require('@vercel/blob');

const PREFIX = 'settings/';
const EMPTY = { wallpaper: '', tiles: {}, tv: { installed: [], at: 0 } };

async function newest() {
  const r = await list({ prefix: PREFIX });
  return (r.blobs || []).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
}
async function load() {
  try {
    const b = await newest();
    if (!b.length) return JSON.parse(JSON.stringify(EMPTY));
    const r = await fetch(b[0].url, { cache: 'no-store' });
    const s = await r.json();
    s.tiles = s.tiles || {}; s.tv = s.tv || { installed: [], at: 0 }; s.wallpaper = s.wallpaper || '';
    return s;
  } catch (e) { return JSON.parse(JSON.stringify(EMPTY)); }
}
async function save(s) {
  await put(PREFIX + Date.now() + '.json', JSON.stringify(s), { access: 'public', addRandomSuffix: false, contentType: 'application/json' });
  try { const b = await newest(); const old = b.slice(3).map(x => x.url); if (old.length) await del(old); } catch (e) {}
}
const str = (v, n) => String(v == null ? '' : v).trim().slice(0, n);
const okUrl = u => !u || /^https:\/\/[^\s"'<>]+$/i.test(u);
const okColor = c => !c || /^#[0-9a-f]{6}$/i.test(c);

module.exports = async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'OPTIONS') return res.status(204).end();
  if (req.method === 'GET') return res.status(200).json(await load());
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });

  let body = req.body;
  if (typeof body === 'string') { try { body = JSON.parse(body); } catch (e) { body = {}; } }
  body = body || {};
  const s = await load();

  // The TV tells the phone page which apps it has. No PIN: it only fills in this list.
  if (body.action === 'report') {
    const items = Array.isArray(body.installed) ? body.installed.slice(0, 100) : [];
    s.tv = { installed: items.map(i => ({ key: str(i.key, 160), name: str(i.name, 60) })).filter(i => i.key), at: Date.now() };
    await save(s);
    return res.status(200).json({ ok: true });
  }

  if (String(body.pin || '') !== String(process.env.APPS_PIN || '')) return res.status(401).json({ error: 'Wrong PIN' });

  if (body.action === 'tile') {
    const key = str(body.key, 160);
    if (!key) return res.status(400).json({ error: 'Missing app' });
    const t = { img: str(body.img, 600), name: str(body.name, 40), color: str(body.color, 7), hidden: !!body.hidden };
    if (!okUrl(t.img)) return res.status(400).json({ error: 'Picture link must start with https://' });
    if (!okColor(t.color)) return res.status(400).json({ error: 'Bad color' });
    if (!t.img && !t.name && !t.color && !t.hidden) delete s.tiles[key]; else s.tiles[key] = t;
  } else if (body.action === 'wallpaper') {
    const w = str(body.img, 600);
    if (!okUrl(w)) return res.status(400).json({ error: 'Picture link must start with https://' });
    s.wallpaper = w;
  } else if (body.action === 'check') {
    return res.status(200).json(s);
  } else return res.status(400).json({ error: 'Unknown action' });

  await save(s);
  return res.status(200).json(s);
};
