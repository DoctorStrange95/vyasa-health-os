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
    telephone: clinic?.phone || d.clinicPhone || undefined,
    isAcceptingNewPatients: d.acceptingPatients ? true : undefined,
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

// ─── The profile as plain HTML, for search engines and slow phones ────────────
// The app draws the page with JavaScript; until it does, the page held only its
// <title> (about 17 words for Google). This puts the doctor's details — what the
// page shows — into <div id="root">. React replaces it when it starts, so
// people see the full page as before; on a slow phone they read this meanwhile.
const NAVY = '#0f2040', TEAL = '#0d9488';
const lines = (s) => String(s ?? '').split(/\r?\n|·|;/).map(x => x.replace(/^[\s•\-–]+/, '').trim()).filter(Boolean);
const rupees = (n) => (n ? `₹${Number(n).toLocaleString('en-IN')}` : '');

function buildBody(d) {
  const clinics = d.clinics?.length ? d.clinics
    : (d.clinicName ? [{ name: d.clinicName, address: d.clinicAddress, phone: d.clinicPhone, timings: d.timings }] : []);
  const degrees = d.degrees || d.qualification || '';
  const box = 'background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:16px 18px;margin:12px 0';
  const h2 = `font-size:15px;font-weight:800;color:${NAVY};margin:0 0 8px`;
  const p = 'font-size:14px;color:#334155;line-height:1.55;margin:4px 0';
  const list = (title, items) => items.length
    ? `<section style="${box}"><h2 style="${h2}">${esc(title)}</h2><ul style="margin:0;padding-left:18px">${items.map(i => `<li style="${p}">${esc(i)}</li>`).join('')}</ul></section>` : '';

  const clinicHtml = clinics.map(c => `<div style="padding:8px 0;border-top:1px solid #f1f5f9">
      <h3 style="font-size:14px;font-weight:700;color:${NAVY};margin:0">${esc(c.name || 'Clinic')}</h3>
      ${c.address ? `<p style="${p}">${esc(c.address)}${c.city && !String(c.address).includes(c.city) ? `, ${esc(c.city)}` : ''}${c.state ? `, ${esc(c.state)}` : ''}</p>` : ''}
      ${c.timings ? `<p style="${p}">Timings: ${esc(c.timings)}</p>` : ''}
      ${c.fee ? `<p style="${p}">Consultation fee: ${rupees(c.fee)}</p>` : ''}
      ${c.phone ? `<p style="${p}">Phone: <a href="tel:${esc(c.phone)}" style="color:${TEAL}">${esc(c.phone)}</a></p>` : ''}
    </div>`).join('');

  const remote = [d.remotePhone && 'phone', d.remoteVideo && 'video'].filter(Boolean);
  const facts = [
    d.specialty || 'Doctor',
    d.yearsExperience ? `${d.yearsExperience}+ years experience` : '',
    d.nmcVerified ? 'Registration verified' : '',
    d.acceptingPatients ? 'Accepting patients' : '',
  ].filter(Boolean);
  // The www.vyasaa.com pages this doctor is listed on (the server names them).
  const findMore = [
    d.specialtyPage ? `<a href="https://www.vyasaa.com/specialists/${encodeURIComponent(d.specialtyPage.slug)}" style="color:${TEAL}">More ${esc(d.specialtyPage.name)}</a>` : '',
    d.cityPage ? `<a href="https://www.vyasaa.com/doctors-in/${encodeURIComponent(d.cityPage.slug)}" style="color:${TEAL}">Doctors, pharmacies and labs in ${esc(d.cityPage.name)}</a>` : '',
    `<a href="https://www.vyasaa.com/consult-online" style="color:${TEAL}">Consult a doctor online</a>`,
    `<a href="https://www.vyasaa.com/" style="color:${TEAL}">Vyasa — doctors, pharmacies and labs in one place</a>`,
  ].filter(Boolean).join(' · ');

  return `<div id="dr-static" style="min-height:100svh;background:#f0f4f8;font-family:Inter,-apple-system,sans-serif">
    <header style="background:linear-gradient(160deg,${NAVY} 0%,#163560 55%,#0d4b6e 100%);color:#fff;padding:28px 20px 32px">
      <div style="max-width:720px;margin:0 auto">
        <p style="font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:#94a3b8;margin:0 0 10px">Vyasa Integrated Healthcare</p>
        <h1 style="font-size:26px;font-weight:800;margin:0">Dr. ${esc(d.name)}</h1>
        ${degrees ? `<p style="font-size:14px;color:#cbd5e1;margin:6px 0 0">${esc(degrees)}</p>` : ''}
        <p style="font-size:14px;color:#e2e8f0;margin:8px 0 0">${facts.map(esc).join(' · ')}</p>
      </div>
    </header>
    <main style="max-width:720px;margin:0 auto;padding:4px 16px 32px">
      <section style="${box}">
        <h2 style="${h2}">Book an appointment</h2>
        <p style="${p}">See Dr. ${esc(d.name)} in clinic${remote.length ? `, or consult by ${remote.join(' or ')}${d.teleFee ? ` (${rupees(d.teleFee)})` : ''}` : ''}. Pick a day and time on this page.</p>
      </section>
      ${clinics.length ? `<section style="${box}"><h2 style="${h2}">${clinics.length > 1 ? 'Clinics' : 'Clinic'}</h2>${clinicHtml}</section>` : ''}
      ${d.bio ? `<section style="${box}"><h2 style="${h2}">About</h2><p style="${p}">${esc(d.bio)}</p></section>` : ''}
      ${list('Services', lines(d.services))}
      ${list('Education', lines(d.education))}
      ${list('Awards', lines(d.awards))}
      ${d.languages ? `<section style="${box}"><h2 style="${h2}">Languages</h2><p style="${p}">${esc(d.languages)}</p></section>` : ''}
      <p style="font-size:13px;color:#64748b;margin:16px 4px">${findMore}</p>
    </main>
  </div>`;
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
      doctor.name = String(doctor.name ?? '').replace(/^\s*(dr\.\s*|dr\s+)+/i, '').trim();
      html = injectMeta(html, doctor, `https://app.vyasaa.com/dr/${encodeURIComponent(params.slug)}`);
      html = html.replace('<div id="root"></div>', `<div id="root">${buildBody(doctor)}</div>`);
    }
  } catch {
    // Backend unreachable — fall through and serve the plain shell
  }

  return new Response(html, {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' },
  });
}
