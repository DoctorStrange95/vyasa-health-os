// SEO middleware for public doctor profiles (/dr/:slug).
// Fetches the doctor from the backend and injects per-doctor <title>, meta
// description, canonical URL, Open Graph tags and Physician JSON-LD into the
// built SPA shell before serving it. The React app hydrates unchanged — if
// anything fails, the untouched index.html is served exactly as before.
const BACKEND = 'https://vyasa-os-backend.onrender.com';

const esc = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

function buildDescription(d) {
  const parts = [];
  const spec = d.specialty ? `${d.specialty}` : 'Doctor';
  const clinic = d.clinics?.[0];
  const place = [clinic?.city || '', clinic?.state || ''].filter(Boolean).join(', ');
  parts.push(`Book an appointment with Dr. ${d.name}, ${spec}${place ? ` in ${place}` : ''}.`);
  if (d.yearsExperience) parts.push(`${d.yearsExperience}+ years experience.`);
  if (d.qualification) parts.push(`${d.qualification}.`);
  if (d.consultationFee) parts.push(`Consultation fee ₹${d.consultationFee}.`);
  parts.push('Online booking via Vyasa Health.');
  const full = parts.join(' ');
  if (full.length <= 158) return full;
  const cut = full.slice(0, 158);
  return cut.slice(0, cut.lastIndexOf(' '));
}

function buildJsonLd(d, pageUrl) {
  const clinic = d.clinics?.[0];
  const ld = {
    '@context': 'https://schema.org',
    '@type': 'Physician',
    name: `Dr. ${d.name}`,
    url: pageUrl,
    medicalSpecialty: d.specialty || undefined,
    description: d.bio ? String(d.bio).slice(0, 300) : undefined,
    image: d.profilePhotoUrl || undefined,
    priceRange: d.consultationFee ? `₹${d.consultationFee}` : undefined,
  };
  if (clinic?.address || clinic?.city) {
    ld.address = {
      '@type': 'PostalAddress',
      streetAddress: clinic.address || undefined,
      addressLocality: clinic.city || undefined,
      addressRegion: clinic.state || undefined,
      postalCode: clinic.pincode || undefined,
      addressCountry: 'IN',
    };
  }
  if (clinic?.lat != null && clinic?.lng != null) {
    ld.geo = { '@type': 'GeoCoordinates', latitude: clinic.lat, longitude: clinic.lng };
  }
  return JSON.stringify(ld).replace(/</g, '\\u003c');
}

function buildKeywords(d) {
  const clinic = d.clinics?.[0];
  const place = [clinic?.city, clinic?.state].filter(Boolean);
  const parts = [
    `Dr. ${d.name}`,
    d.specialty ? `${d.specialty} doctor` : '',
    ...place.map(p => `doctor in ${p}`),
    d.specialty && place[0] ? `${d.specialty} in ${place[0]}` : '',
    'book appointment online',
    'NMC verified doctor India',
    'Vyasa Health',
  ].filter(Boolean);
  return esc(parts.join(', '));
}

// A short fingerprint of what's on the card, so WhatsApp re-reads it after a profile change.
function fingerprint(str) {
  let h = 5381;
  for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  return h.toString(36);
}
/** The doctor's share picture: photo, name, degrees, specialty (drawn by the backend, cached at the edge). */
function cardUrl(d, pageUrl) {
  const slug = pageUrl.split('/dr/')[1] || '';
  const v = fingerprint([d.name, d.degrees, d.qualification, d.specialty, d.profilePhotoUrl, d.clinics?.[0]?.city].join('|'));
  return `https://app.vyasaa.com/card/doctor/${slug}.jpg?v=${v}`;
}

function injectMeta(html, d, pageUrl) {
  const clinic = d.clinics?.[0];
  const city = clinic?.city || '';
  const title = esc(
    `Dr. ${d.name}${(d.degrees || d.qualification) ? ` (${d.degrees || d.qualification})` : ''} — ${d.specialty || 'Doctor'}${city ? ` in ${city}` : ''} | Book Appointment | Vyasa Health`
  );
  const desc = esc(buildDescription(d));

  html = html
    .replace(/<title>[\s\S]*?<\/title>/, `<title>${title}</title>`)
    .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
    .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`)
    .replace(/(<meta property="og:url" content=")[^"]*(")/, `$1${esc(pageUrl)}$2`)
    .replace(/(<meta property="og:type" content=")[^"]*(")/, '$1profile$2')
    .replace(/(<meta name="twitter:title" content=")[^"]*(")/, `$1${title}$2`)
    .replace(/(<meta name="twitter:description" content=")[^"]*(")/, `$1${desc}$2`)
    // The default Vyasa logo tags go: the doctor's own card replaces them (the first og:image wins).
    .replace(/<meta property="og:image(?::width|:height|:type)?"[^>]*>\s*/g, '')
    .replace(/<meta name="twitter:(card|image)"[^>]*>\s*/g, '');

  const extra =
    `<link rel="canonical" href="${esc(pageUrl)}" />\n` +
    `    <link rel="alternate" hreflang="en-IN" href="${esc(pageUrl)}" />\n` +
    `    <meta name="keywords" content="${buildKeywords(d)}" />\n` +
    `    <meta name="geo.region" content="IN" />\n` +
    `    <meta name="robots" content="index, follow, max-snippet:-1, max-image-preview:large, max-video-preview:-1" />\n` +
    `    <meta property="og:image" content="${esc(cardUrl(d, pageUrl))}" />\n` +
    `    <meta property="og:image:width" content="1200" />\n` +
    `    <meta property="og:image:height" content="630" />\n` +
    `    <meta property="og:image:type" content="image/jpeg" />\n` +
    `    <meta property="og:image:alt" content="${title}" />\n` +
    `    <meta name="twitter:image" content="${esc(cardUrl(d, pageUrl))}" />\n` +
    `    <meta name="twitter:card" content="summary_large_image" />\n` +
    `    <script type="application/ld+json">${buildJsonLd(d, pageUrl)}</script>\n  `;
  return html.replace('</head>', `${extra}</head>`);
}

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const shell = await env.ASSETS.fetch(new URL('/index.html', url.origin));
  let html = await shell.text();

  try {
    const r = await fetch(`${BACKEND}/public/doctor/${encodeURIComponent(params.slug)}`, {
      cf: { cacheTtl: 300, cacheEverything: true },
    });
    if (r.status === 404) {
      // Unknown slug: serve the shell as a real 404 so crawlers drop it
      return new Response(html, {
        status: 404,
        headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
      });
    }
    if (r.ok) {
      const doctor = await r.json();
      // Names are stored as "Dr. Chandan Raman"; this page adds "Dr." itself, so keep it once.
      doctor.name = String(doctor.name ?? '').replace(/^\s*(dr\.?\s+)+/i, '').trim();
      html = injectMeta(html, doctor, `https://app.vyasaa.com/dr/${encodeURIComponent(params.slug)}`);
    }
  } catch {
    // Backend unreachable — fall through and serve the plain shell
  }

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
