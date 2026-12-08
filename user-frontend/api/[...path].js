export default async function handler(req, res) {
  const target = process.env.API_URL || process.env.RAILWAY_URL || 'https://publishflow-v2-production.up.railway.app';
  if (!target) {
    res.status(503).json({ message: 'API_URL is not set' });
    return;
  }

  const parts = [].concat(req.query.path || []).filter(Boolean);
  const incoming = new URL(req.url, 'http://internal.local');
  const destination = new URL(`${target.replace(/\/$/, '')}/${parts.join('/')}`);
  destination.search = incoming.search;

  const headers = {};
  for (const name of ['content-type', 'cookie', 'authorization', 'accept']) {
    if (req.headers[name]) headers[name] = req.headers[name];
  }

  const response = await fetch(destination, {
    method: req.method,
    headers,
    body: ['GET', 'HEAD'].includes(req.method) || req.body == null
      ? undefined
      : (typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body)),
  });

  res.status(response.status);
  const contentType = response.headers.get('content-type');
  if (contentType) res.setHeader('content-type', contentType);
  const cookies = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  if (cookies.length) res.setHeader('set-cookie', cookies);
  res.send(Buffer.from(await response.arrayBuffer()));
}
