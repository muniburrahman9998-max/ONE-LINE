const toRad = n => n * Math.PI / 180;
export function distanceKm(aLat, aLng, bLat, bLng) {
  const R = 6371, dLat = toRad(bLat-aLat), dLng = toRad(bLng-aLng);
  const x = Math.sin(dLat/2)**2 + Math.cos(toRad(aLat))*Math.cos(toRad(bLat))*Math.sin(dLng/2)**2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

// Address-only customer experience: geocode server-side using OpenStreetMap Nominatim.
// For production, use a commercial geocoder with an API key, usage limits and a proper User-Agent.
export async function geocodeAddress(address, city) {
  const q = encodeURIComponent(`${address}, ${city}, Pakistan`);
  const response = await fetch(`https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${q}`, {
    headers: { "User-Agent": "ONE-LINE/1.0 (configure-your-contact-email)" }
  });
  if (!response.ok) throw new Error("Address lookup is temporarily unavailable.");
  const rows = await response.json();
  if (!rows.length) throw new Error("We could not locate this address. Please add more detail to your home address.");
  return { lat: Number(rows[0].lat), lng: Number(rows[0].lon) };
}
export async function quoteDelivery(homeAddress, city) {
  const storeLat = Number(process.env.STORE_LAT), storeLng = Number(process.env.STORE_LNG);
  if (!Number.isFinite(storeLat) || !Number.isFinite(storeLng)) throw new Error("Store coordinates are not configured.");
  const point = await geocodeAddress(homeAddress, city);
  const km = distanceKm(storeLat, storeLng, point.lat, point.lng);
  const max = Number(process.env.MAX_DELIVERY_KM || 50);

  if (km > max) return { eligible: false, distanceKm: Number(km.toFixed(1)), maxDistanceKm: max };
  
  const fee = Math.round(Number(process.env.DELIVERY_BASE_FEE || 80) + km * Number(process.env.DELIVERY_RATE_PER_KM || 25));
  return { 
     eligible: true,
     distanceKm: Number(km.toFixed(1)),
     deliveryFee: fee,
     maxDistanceKm: max

   };
}
