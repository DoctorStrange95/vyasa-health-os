import { STATES } from './portal';

/** Match a reverse-geocoded state name to our list ("Jammu and Kashmir" → "Jammu & Kashmir"). */
function matchState(name: string): string {
  const n = name.toLowerCase().replace(/ and /g, ' & ').trim();
  return STATES.find(s => s.toLowerCase() === n) ?? STATES.find(s => n.includes(s.toLowerCase())) ?? '';
}

/** The shop's GPS position and, when it can be looked up, its address (OpenStreetMap). Rejects with a message to show. */
export function locateShop(): Promise<{ lat: number; lng: number; found: { street: string; city: string; state: string; pincode: string } | null }> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('This device cannot share its location — type the address instead.')); return; }
    navigator.geolocation.getCurrentPosition(async pos => {
      const lat = Number(pos.coords.latitude.toFixed(6)), lng = Number(pos.coords.longitude.toFixed(6));
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat}&lon=${lng}&addressdetails=1&zoom=18`, { headers: { 'Accept-Language': 'en' } });
        const j = await r.json() as { address?: Record<string, string> };
        const a = j.address ?? {};
        resolve({ lat, lng, found: {
          street: [a.house_number, a.building || a.shop || a.amenity, a.road, a.neighbourhood || a.suburb || a.quarter].filter(Boolean).join(', '),
          city: a.city || a.town || a.village || a.municipality || a.city_district || a.county || '',
          state: matchState(a.state ?? ''),
          pincode: (a.postcode ?? '').replace(/\D/g, '').slice(0, 6),
        } });
      } catch { resolve({ lat, lng, found: null }); }
    }, () => reject(new Error('Location was not shared — allow it in the browser, or type the address.')),
    { enableHighAccuracy: true, timeout: 15000, maximumAge: 60_000 });
  });
}
