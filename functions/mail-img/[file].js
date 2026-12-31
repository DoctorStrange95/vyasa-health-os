// Pictures inside Vyasa emails (a campaign banner, or one in an email to one person).
// Emails point here, at app.vyasaa.com/mail-img/<id>.<ext>, so a picture shows even while
// the Vyasa server is asleep:
//  • with the R2 bucket bound to this app as MEDIA (wrangler.toml), it is read straight
//    from R2 — only the email-images/ folder, never anything else in the bucket;
//  • without it, it is fetched once from the server and then kept at Cloudflare's edge.
const BACKEND = 'https://vyasa-os-backend.onrender.com';
const FILE = /^[A-Za-z0-9_-]{16}\.(jpg|png|gif|webp)$/;
const TYPES = { jpg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp' };
const KEEP = 'public, max-age=31536000, immutable';

export async function onRequestGet({ params, env, request, waitUntil }) {
  const file = String(params.file || '');
  if (!FILE.test(file)) return new Response('Not found', { status: 404 });
  const type = TYPES[file.split('.').pop()];

  if (env.MEDIA) {
    const obj = await env.MEDIA.get(`email-images/${file}`);
    if (!obj) return new Response('Not found', { status: 404 });
    return new Response(obj.body, { headers: { 'content-type': type, 'cache-control': KEEP, etag: obj.httpEtag } });
  }

  const cache = caches.default;
  const key = new Request(new URL(request.url).toString(), { method: 'GET' });
  const hit = await cache.match(key);
  if (hit) return hit;
  const r = await fetch(`${BACKEND}/t/img/${file}`);
  if (!r.ok) return new Response('Not found', { status: 404 });
  const res = new Response(r.body, { headers: { 'content-type': type, 'cache-control': KEEP } });
  waitUntil(cache.put(key, res.clone()));
  return res;
}
