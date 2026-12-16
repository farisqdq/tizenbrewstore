const { put, list, del } = require('@vercel/blob');

// Every save gets a new file name, so reads never hit a stale cached copy.
async function latest() {
  const r = await list({ prefix: 'apps/' });
  const blobs = (r.blobs || []).sort((a, b) => new Date(b.uploadedAt) - new Date(a.uploadedAt));
  return blobs;
}

async function load() {
  try {
    const blobs = await latest();
    if (blobs.length) {
      const r = await fetch(blobs[0].url, { cache: 'no-store' });
      if (r.ok) { const l = await r.json(); return Array.isArray(l) ? l : []; }
    }
    // older single-file storage
    const legacy = await list({ prefix: 'apps.json' });
    if (legacy.blobs && legacy.blobs[0]) {
      const r = await fetch(legacy.blobs[0].url + '?t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) { const l = await r.json(); return Array.isArray(l) ? l : []; }
    }
    return [];
  } catch (e) {
    return [];
  }
}

async function save(items) {
  await put('apps/' + Date.now() + '.json', JSON.stringify(items), {
    access: 'public',
    addRandomSuffix: false,
    contentType: 'application/json'
  });
  try {
    const blobs = await latest();
    const old = blobs.slice(3).map(b => b.url);
    if (old.length) await del(old);
  } catch (e) {}
}

function cleanUrl(u) {
  u = String(u || '').trim();
  if (!/^https?:\/\//i.test(u)) u = 'https://' + u;
  try { return new URL(u).href; } catch (e) { return null; }
}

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

  if (String(body.pin || '') !== String(process.env.APPS_PIN || '')) {
    return res.status(401).json({ error: 'Wrong PIN' });
  }

  const list = await load();

  if (body.action === 'addModule') {
    let m = String(body.module || '').trim().replace(/^https?:\/\/(www\.)?github\.com\//i, 'gh/').replace(/\.git$/, '').replace(/\/$/, '');
    if (!/^(npm|gh)\//.test(m)) m = (m.indexOf('/') > 0 && m.charAt(0) !== '@') ? 'gh/' + m : 'npm/' + m;
    if (!/^(npm|gh)\/[A-Za-z0-9@._\/-]{2,120}$/.test(m)) return res.status(400).json({ error: 'That does not look like a module name' });
    list.push({ id: Date.now().toString(36), kind: 'module', name: m.replace(/^(npm|gh)\//, ''), module: m });
  } else if (body.action === 'add') {
    const name = String(body.name || '').trim().slice(0, 40);
    const url = cleanUrl(body.url);
    if (!name || !url) return res.status(400).json({ error: 'Name and a valid link are needed' });
    list.push({ id: Date.now().toString(36), name, url });
  } else if (body.action === 'remove') {
    const i = list.findIndex(a => a.id === body.id);
    if (i !== -1) list.splice(i, 1);
  } else if (body.action === 'move') {
    const i = list.findIndex(a => a.id === body.id);
    const j = i + (body.dir === 'up' ? -1 : 1);
    if (i !== -1 && j >= 0 && j < list.length) { const t = list[i]; list[i] = list[j]; list[j] = t; }
  } else if (body.action === 'check') {
    return res.status(200).json(list);
  } else {
    return res.status(400).json({ error: 'Unknown action' });
  }

  await save(list);
  return res.status(200).json(list);
};
