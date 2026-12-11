// Invite links (/r/:code): WhatsApp, Facebook and LinkedIn read the page's
// preview tags, so put "Dr X invited you to Vyasa" and a picture card in them.
// People get the normal app (the React page reads the invite itself). If
// anything fails, the untouched app page is served exactly as before.
const BACKEND = 'https://vyasa-os-backend.onrender.com';
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function inject(html, inv, pageUrl, origin) {
  const title = esc(`${inv.name} invited you to Vyasa`);
  const desc = esc(
    inv.kind === 'doctor'
      ? `${[inv.degrees, inv.specialty, inv.city].filter(Boolean).join(' · ')}${inv.degrees || inv.specialty || inv.city ? '. ' : ''}Free digital prescriptions, patient records and online bookings for doctors — join in 2 minutes.`
      : inv.kind === 'pharmacy' || inv.kind === 'lab'
        ? 'Send your prescription from your phone and get a quote — join Vyasa in a minute.'
        : 'See a doctor, keep your family’s health records and order medicines and tests — join Vyasa in a minute.'
  );
  const image = esc(`${origin}/card/invite/${encodeURIComponent(inv.code)}.jpg?v=${encodeURIComponent(inv.v || '')}`);
  // Replace the app's default tags (never add a second og:image — the first one wins).
  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/<meta property="og:(title|description|url|image|image:width|image:height|image:type)"[^>]*>\s*/g, '')
    .replace(/<meta name="twitter:(card|title|description|image)"[^>]*>\s*/g, '')
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`);
  const tags =
    `<meta property="og:title" content="${title}" />\n` +
    `    <meta property="og:description" content="${desc}" />\n` +
    `    <meta property="og:url" content="${esc(pageUrl)}" />\n` +
    `    <meta property="og:image" content="${image}" />\n` +
    `    <meta property="og:image:width" content="1200" />\n` +
    `    <meta property="og:image:height" content="630" />\n` +
    `    <meta property="og:image:type" content="image/jpeg" />\n` +
    `    <meta name="twitter:card" content="summary_large_image" />\n` +
    `    <meta name="twitter:title" content="${title}" />\n` +
    `    <meta name="twitter:description" content="${desc}" />\n` +
    `    <meta name="twitter:image" content="${image}" />\n` +
    `    <meta name="robots" content="noindex" />\n  `;
  return html.replace('</head>', `${tags}</head>`);
}

export async function onRequestGet({ request, env, params, waitUntil }) {
  const url = new URL(request.url);
  const shell = await env.ASSETS.fetch(new URL('/index.html', url.origin));
  let html = await shell.text();
  try {
    const r = await fetch(`${BACKEND}/public/invite/${encodeURIComponent(params.code)}`, { cf: { cacheTtl: 300, cacheEverything: true } });
    if (r.ok) {
      const inv = await r.json();
      html = inject(html, inv, `${url.origin}/r/${encodeURIComponent(params.code)}`, url.origin);
      // Warm the picture so the preview appears straight away.
      waitUntil(fetch(`${url.origin}/card/invite/${encodeURIComponent(inv.code)}.jpg?v=${encodeURIComponent(inv.v || '')}`).catch(() => {}));
    }
  } catch { /* backend unreachable: plain page */ }
  return new Response(html, { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
}
