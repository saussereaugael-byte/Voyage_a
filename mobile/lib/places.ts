export interface Place {
  id: string;
  name: string;
  kind: string;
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
      }));
  } catch {
    return [];
  }
}

export async function nearbyRestaurants(city: string, limit = 5): Promise<Place[]> {
  const geo = await geocodeCity(city);
  if (!geo) return [];
  const r = 0.02; // ~2 km autour du centre
  const q = `[out:json];(node["amenity"="restaurant"](around:${r * 111000},${geo.latitude},${geo.longitude});way["amenity"="restaurant"](around:${r * 111000},${geo.latitude},${geo.longitude}););out tags ${limit};`;
  return overpass(q);
}

export async function nearbyMuseums(city: string, limit = 5): Promise<Place[]> {
  const geo = await geocodeCity(city);
  if (!geo) return [];
  const r = 0.03;
  const q = `[out:json];(node["tourism"="museum"](around:${r * 111000},${geo.latitude},${geo.longitude});way["tourism"="museum"](around:${r * 111000},${geo.latitude},${geo.longitude}););out tags ${limit};`;
  return overpass(q);
}
