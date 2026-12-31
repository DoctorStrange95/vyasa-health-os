// Visit events from the app (src/lib/analytics.ts) arrive here, on the app's own address,
// so Cloudflare can add the visitor's approximate city (from the connection, never GPS)
// before passing them to the Vyasa server. The visitor never waits: we answer at once
// and hand the events on in the background.
const BACKEND = 'https://vyasa-os-backend.onrender.com';

export async function onRequestPost({ request, waitUntil }) {
  const body = await request.text();
  if (!body || body.length > 64_000) return new Response(null, { status: 204 });
  const cf = request.cf || {};
  const enc = (v) => encodeURIComponent(String(v || '').slice(0, 60));
  waitUntil(
    fetch(`${BACKEND}/api/events/batch`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'user-agent': request.headers.get('user-agent') || '',
        'x-vy-city': enc(cf.city),
        'x-vy-region': enc(cf.region),
        'x-vy-country': enc(cf.country),
        'x-vy-edge': 'app',
      },
      body,
    }).catch(() => {}),
  );
  return new Response(null, { status: 204 });
}
