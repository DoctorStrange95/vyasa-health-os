export interface Pin { lat: number; lng: number }

/** A Google Maps link for a pin — opens directions on any phone. */
export const mapsLink = (p: Pin) => `https://www.google.com/maps/search/?api=1&query=${p.lat.toFixed(6)},${p.lng.toFixed(6)}`;
