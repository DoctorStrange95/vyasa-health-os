import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, LocateFixed, MapPin, X } from 'lucide-react';
import type { Map as LeafletMap, Marker } from 'leaflet';

import type { Pin } from '@/lib/maps';

/**
 * Pin the exact spot for a home delivery / sample collection: "Use my current
 * location", then drag the pin (or tap the map) to the door. The map loads
 * only when opened. Optional — the typed address still works without it.
 */
export function LocationPicker({ value, onChange }: { value: Pin | null; onChange: (p: Pin | null) => void }) {
  const [open, setOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState('');
  const box = useRef<HTMLDivElement>(null);
  const map = useRef<LeafletMap | null>(null);
  const marker = useRef<Marker | null>(null);
  const placeRef = useRef<((p: Pin) => void) | null>(null);
  const latest = useRef(onChange);
  useEffect(() => { latest.current = onChange; }, [onChange]);

  // Build the map when opened (Leaflet and its styles load only now).
  useEffect(() => {
    if (!open || !box.current || map.current) return;
    let cancelled = false;
    void Promise.all([import('leaflet'), import('leaflet/dist/leaflet.css')]).then(([L]) => {
      if (cancelled || !box.current) return;
      const start = value ?? { lat: 22.5726, lng: 88.3639 };
      const m = L.map(box.current, { zoomControl: true, attributionControl: true }).setView([start.lat, start.lng], value ? 17 : 5);
      L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
        maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>',
      }).addTo(m);
      const icon = L.divIcon({
        className: '', iconSize: [28, 40], iconAnchor: [14, 40],
        html: '<svg width="28" height="40" viewBox="0 0 28 40" xmlns="http://www.w3.org/2000/svg"><path d="M14 0C6.3 0 0 6.2 0 13.9 0 24.3 14 40 14 40s14-15.7 14-26.1C28 6.2 21.7 0 14 0z" fill="#0d9488"/><circle cx="14" cy="14" r="5.5" fill="#fff"/></svg>',
      });
      const place = (p: Pin) => {
        if (!marker.current) {
          marker.current = L.marker([p.lat, p.lng], { draggable: true, icon }).addTo(m);
          marker.current.on('dragend', () => { const ll = marker.current!.getLatLng(); latest.current({ lat: ll.lat, lng: ll.lng }); });
        } else marker.current.setLatLng([p.lat, p.lng]);
        latest.current(p);
      };
      if (value) place(value);
      m.on('click', e => {
        place({ lat: e.latlng.lat, lng: e.latlng.lng });
        if (m.getZoom() < 15) m.setView(e.latlng, 16); // zoomed out: come close, to set it on the door
      });
      map.current = m;
      placeRef.current = place;
      setTimeout(() => m.invalidateSize(), 50);
    });
    return () => { cancelled = true; };
  }, [open, value]);

  // Remove the map when closed.
  useEffect(() => () => { map.current?.remove(); map.current = null; marker.current = null; }, []);

  function locate() {
    setErr('');
    if (!navigator.geolocation) { setErr('This phone cannot share its location — tap the map to place the pin'); return; }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      pos => {
        setLocating(false);
        const p = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        if (map.current) { map.current.setView([p.lat, p.lng], 17); placeRef.current?.(p); } else onChange(p);
      },
      () => { setLocating(false); setErr('Location was not shared — tap the map to place the pin'); },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 60_000 },
    );
  }

  if (!open) {
    return value ? (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 flex items-center gap-2 text-sm">
        <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-none" />
        <span className="flex-1 min-w-0 text-emerald-900 font-semibold">Location pinned</span>
        <button type="button" className="text-xs font-semibold text-teal-700" onClick={() => setOpen(true)}>Change</button>
        <button type="button" className="p-1 rounded text-slate-400 hover:text-slate-700" aria-label="Remove the pin" onClick={() => onChange(null)}><X className="w-4 h-4" /></button>
      </div>
    ) : (
      <button type="button" className="btn-secondary btn-sm w-full justify-center" onClick={() => { setOpen(true); if (!value) setTimeout(locate, 100); }}>
        <MapPin className="w-4 h-4" /> Pin the exact location on a map <span className="font-normal text-slate-500">(recommended)</span>
      </button>
    );
  }
  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border-b border-slate-200 text-xs text-slate-600">
        <span className="flex-1">Drag the pin (or tap the map) to your door.</span>
        <button type="button" className="btn-secondary btn-sm !py-1" onClick={locate} disabled={locating}>
          {locating ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LocateFixed className="w-3.5 h-3.5" />} My location
        </button>
      </div>
      <div ref={box} className="h-56 w-full bg-slate-100" />
      {err && <p className="px-3 py-1.5 text-xs text-amber-800 bg-amber-50">{err}</p>}
      <div className="flex justify-end gap-2 px-3 py-2 border-t border-slate-200">
        {value && <button type="button" className="text-xs font-semibold text-slate-500 mr-auto" onClick={() => { onChange(null); marker.current?.remove(); marker.current = null; }}>Remove pin</button>}
        <button type="button" className="btn-primary btn-sm" onClick={() => { map.current?.remove(); map.current = null; marker.current = null; setOpen(false); }}>
          {value ? 'Done' : 'Close'}
        </button>
      </div>
    </div>
  );
}
