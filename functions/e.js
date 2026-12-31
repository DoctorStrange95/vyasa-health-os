// Visit events from the app (src/lib/analytics.ts) arrive here, on the app's own address,
// so Cloudflare can add the visitor's approximate city (from the connection, never GPS)
// before passing them to the Vyasa server. The visitor never waits — the browser sends
// these in the background (sendBeacon) — so we wait as long as the server needs to wake
// up (it sleeps when idle and can take about a minute), then answer.
const BACKEND = 'https://vyasa-os-backend.onrender.com';

export async function onRequestPost({ request, waitUntil }) {
  const body = await request.text();
  if (!body || body.length > 64_000) return new Response(null, { status: 204 });
  const cf = request.cf || {};
  const enc = (v) => encodeURIComponent(String(v || '').slice(0, 60));
  const sent = fetch(`${BACKEND}/api/events/batch`, {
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
    signal: AbortSignal.timeout(90_000),
  }).catch(() => {});
  // Also hand it to waitUntil, so it still finishes if the browser drops the connection.
  waitUntil(sent);
  await sent;
  return new Response(null, { status: 204 });
}
