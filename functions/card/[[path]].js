// Share-card pictures (/card/invite/:code.jpg, /card/doctor/:slug.jpg), drawn by
// the backend and kept at Cloudflare's edge for a day, so link previews load
// fast even while the backend is waking up.
const BACKEND = 'https://vyasa-os-backend.onrender.com';
const OK = /^(invite|doctor)\/[A-Za-z0-9._-]{1,120}\.(png|jpg)$/;

export async function onRequestGet({ request, params }) {
  const path = (params.path || []).join('/');
  if (!OK.test(path)) return new Response('Not found', { status: 404 });
  const v = new URL(request.url).searchParams.get('v') || '';
  const r = await fetch(`${BACKEND}/public/card/${path}${v ? `?v=${encodeURIComponent(v)}` : ''}`, {
    cf: { cacheTtl: 86400, cacheEverything: true, cacheTtlByStatus: { '200-299': 86400, '404': 60, '500-599': 0 } },
  });
  if (!r.ok) return new Response('Not found', { status: r.status === 404 ? 404 : 502 });
  return new Response(r.body, {
    headers: { 'Content-Type': r.headers.get('content-type') || 'image/jpeg', 'Cache-Control': 'public, max-age=86400', 'Access-Control-Allow-Origin': '*' },
  });
}
