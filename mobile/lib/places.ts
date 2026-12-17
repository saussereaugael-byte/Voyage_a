export interface Place {
  id: string;
  name: string;
  kind: string;
  photoUrl: string | null;
}

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ?? '';

async function googleNearby(
  geo: { latitude: number; longitude: number },
  type: string,
  limit: number
): Promise<Place[]> {
  if (!GOOGLE_KEY) return [];
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-GOOG-APIKEY': GOOGLE_KEY,
        'X-GOOG-FIELDMASK': 'places.id,places.displayName,places.types,places.photos',
      },
      body: JSON.stringify({
        includedTypes: [type],
        maxResultCount: limit,
        locationRestriction: { circle: { center: geo, radius: 2500 } },
      }),
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.places ?? []).map((p: { id: string; displayName?: { text: string }; types?: string[]; photos?: { name: string }[] }) => ({
      id: p.id,
      name: p.displayName?.text ?? 'Sans nom',
      kind: p.types?.[0] ?? type,
      photoUrl: p.photos?.[0]?.name
        ? `https://places.googleapis.com/v1/${p.photos[0].name}/media?maxHeightPx=600&key=${GOOGLE_KEY}`
        : null,
    }));
  } catch {
    return [];
  }
}

export async function geocodeCity(city: string): Promise<{ latitude: number; longitude: number } | null> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=1&language=fr`;
    const res = await fetch(url);
    if (!res.ok) return null;
    const json = await res.json();
    if (!json.results?.length) return null;
    return { latitude: json.results[0].latitude, longitude: json.results[0].longitude };
  } catch {
    return null;
  }
}

async function overpass(query: string): Promise<Place[]> {
  try {
    const res = await fetch('https://overpass-api.de/api/interpreter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: `data=${encodeURIComponent(query)}`,
    });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.elements ?? [])
      .filter((el: { tags?: Record<string, string> }) => el.tags?.name)
      .map((el: { id: number; tags: Record<string, string> }) => ({
        id: String(el.id),
        name: el.tags.name,
        kind: el.tags.amenity ?? el.tags.tourism ?? el.tags.shop ?? 'lieu',
        photoUrl: null,
      }));
  } catch {
    return [];
  }
}

export async function nearbyRestaurants(city: string, limit = 5): Promise<Place[]> {
  const geo = await geocodeCity(city);
  if (!geo) return [];
  const google = await googleNearby(geo, 'restaurant', limit);
  if (google.length > 0) return google;
  const r = 0.02; // ~2 km autour du centre
  const q = `[out:json];(node["amenity"="restaurant"](around:${r * 111000},${geo.latitude},${geo.longitude});way["amenity"="restaurant"](around:${r * 111000},${geo.latitude},${geo.longitude}););out tags ${limit};`;
  return overpass(q);
}

export async function nearbyMuseums(city: string, limit = 5): Promise<Place[]> {
  const geo = await geocodeCity(city);
  if (!geo) return [];
  const google = await googleNearby(geo, 'museum', limit);
  if (google.length > 0) return google;
  const r = 0.03;
  const q = `[out:json];(node["tourism"="museum"](around:${r * 111000},${geo.latitude},${geo.longitude});way["tourism"="museum"](around:${r * 111000},${geo.latitude},${geo.longitude}););out tags ${limit};`;
  return overpass(q);
}
