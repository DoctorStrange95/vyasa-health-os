// Proxies the dynamically generated sitemap from the backend so it is served
// on app.vyasaa.com (same origin as the doctor profile URLs it lists).
const BACKEND = 'https://vyasa-os-backend.onrender.com';

export async function onRequestGet() {
  try {
    const r = await fetch(`${BACKEND}/public/sitemap.xml`, {
      // Keep a good copy for an hour, never an error (the server may be waking up).
      cf: { cacheTtlByStatus: { '200-299': 3600, '400-599': 0 }, cacheEverything: true },
    });
    if (!r.ok) return new Response('Sitemap unavailable', { status: 503 });
    return new Response(await r.text(), {
      headers: {
        'Content-Type': 'application/xml; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      },
    });
  } catch {
    return new Response('Sitemap unavailable', { status: 503 });
  }
}
