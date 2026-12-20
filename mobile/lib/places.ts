import type { SuggestionTheme } from './types';

export interface Place {
  id: string;
  name: string;
  kind: string;
  photoUrl: string | null;
  address: string | null;
  openingHours: string | null;
  lat: number | null;
  lng: number | null;
  provider: 'google' | 'osm';
  source: string;
  sourceUrl: string | null;
}

interface GeoPoint {
  latitude: number;
  longitude: number;
}

interface GooglePlace {
  id: string;
  displayName?: { text: string };
  types?: string[];
  photos?: { name: string }[];
  formattedAddress?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  googleMapsUri?: string;
  location?: { latitude: number; longitude: number };
}

interface NominatimPlace {
  osm_type?: string;
  osm_id?: number;
  lat?: string;
  lon?: string;
  category?: string;
  type?: string;
  name?: string;
  display_name?: string;
  extratags?: Record<string, string>;
}

interface PhotonFeature {
  properties?: {
    osm_type?: string;
    osm_id?: number;
    osm_key?: string;
    osm_value?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    locality?: string;
    district?: string;
    city?: string;
    postcode?: string;
    country?: string;
    opening_hours?: string;
  };
  geometry?: { coordinates?: [number, number] };
}

const GOOGLE_KEY = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY ?? '';

async function googleNearby(
  geo: GeoPoint,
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
        'X-GOOG-FIELDMASK': 'places.id,places.displayName,places.types,places.photos,places.formattedAddress,places.googleMapsUri,places.location',
      },
      body: JSON.stringify({
        includedTypes: [type],
        maxResultCount: limit,
        locationRestriction: { circle: { center: geo, radius: 5000 } },
      }),
    });
    if (!res.ok) return [];
    const json = await res.json() as { places?: GooglePlace[] };
    return (json.places ?? []).map((place) => ({
      id: `google:${place.id}`,
      name: place.displayName?.text ?? 'Sans nom',
      kind: place.types?.[0] ?? type,
      photoUrl: place.photos?.[0]?.name
        ? `https://places.googleapis.com/v1/${place.photos[0].name}/media?maxHeightPx=600&key=${GOOGLE_KEY}`
        : null,
      address: place.formattedAddress ?? null,
      openingHours: place.regularOpeningHours?.weekdayDescriptions?.join(' · ') ?? null,
      lat: place.location?.latitude ?? null,
      lng: place.location?.longitude ?? null,
      provider: 'google',
      source: 'Google Places',
      sourceUrl: place.googleMapsUri ?? null,
    }));
  } catch {
    return [];
  }
}

export async function geocodeCity(city: string): Promise<GeoPoint | null> {
  const parts = city.split(',').map((part) => part.trim()).filter(Boolean);
  const candidates = [...new Set([
    city,
    ...(parts.length > 2 ? parts.slice(0, -2) : parts.slice(0, -1)),
    parts.length > 1 ? parts.slice(-2).join(", ") : null,
    ...parts,
  ])].filter((candidate): candidate is string => Boolean(candidate));
  for (const candidate of candidates) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(candidate)}&count=1&language=fr`;
      const res = await fetch(url);
      if (!res.ok) return null;
      const json = await res.json() as { results?: { latitude: number; longitude: number }[] };
      if (json.results?.length) {
        return { latitude: json.results[0].latitude, longitude: json.results[0].longitude };
      }
    } catch {
      return null;
    }
  }
  return null;
}

function distanceMeters(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const lat = (aLat - bLat) * 111000;
  const lng = (aLng - bLng) * 111000 * Math.cos((aLat * Math.PI) / 180);
  return Math.sqrt(lat * lat + lng * lng);
}

async function fetchNominatimNearby(
  city: string,
  query: string,
  geo: GeoPoint | null,
  limit: number
): Promise<Place[] | null> {
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${Math.min(limit * 2, 50)}&addressdetails=1&extratags=1&accept-language=fr&q=${encodeURIComponent(`${query} near ${city}`)}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Voyage_a/1.0 (https://github.com/saussereaugael-byte/Voyage_a)' },
    });
    if (!res.ok) return null;
    const json = await res.json() as NominatimPlace[];
    return json
      .filter((place) => Boolean(place.name && place.osm_id && place.lat && place.lon))
      .map((place): Place => {
        const type = place.osm_type ?? 'node';
        return {
          id: `osm:${type}/${place.osm_id ?? ''}`,
          name: place.name ?? '',
          kind: place.type ?? place.category ?? query,
          photoUrl: null,
          address: place.display_name ?? null,
          openingHours: place.extratags?.opening_hours ?? null,
          lat: Number(place.lat),
          lng: Number(place.lon),
          provider: 'osm',
          source: 'OpenStreetMap',
          sourceUrl: `https://www.openstreetmap.org/${type}/${place.osm_id ?? ''}`,
        };
      })
      .filter((place) => {
        if (!geo || place.lat === null || place.lng === null) return true;
        return distanceMeters(place.lat, place.lng, geo.latitude, geo.longitude) <= 5000;
      })
      .slice(0, limit);
  } catch {
    return null;
  }
}

let nominatimQueue: Promise<void> = Promise.resolve();
let lastNominatimRequest = 0;

async function nominatimNearby(
  city: string,
  query: string,
  geo: GeoPoint | null,
  limit: number
): Promise<Place[] | null> {
  const run = nominatimQueue.then(async () => {
    const wait = Math.max(0, 1100 - (Date.now() - lastNominatimRequest));
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastNominatimRequest = Date.now();
    return fetchNominatimNearby(city, query, geo, limit);
  });
  nominatimQueue = run.then(() => undefined, () => undefined);
  return run;
}

async function photonNearby(
  city: string,
  query: string,
  geo: GeoPoint | null,
  limit: number
): Promise<Place[]> {
  try {
    const bias = geo ? `&lat=${geo.latitude}&lon=${geo.longitude}` : '';
    const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(`${query} ${city}`)}&limit=${Math.min(limit * 2, 50)}&lang=fr${bias}`;
    const res = await fetch(url, {
      headers: { Accept: 'application/json', 'User-Agent': 'Voyage_a/1.0 (https://github.com/saussereaugael-byte/Voyage_a)' },
    });
    if (!res.ok) return [];
    const json = await res.json() as { features?: PhotonFeature[] };
    const osmTypes: Record<string, string> = { N: 'node', W: 'way', R: 'relation' };
    return (json.features ?? [])
      .filter((feature) => Boolean(feature.properties?.name && feature.properties.osm_id && feature.geometry?.coordinates?.length === 2))
      .map((feature): Place => {
        const properties = feature.properties ?? {};
        const coordinates = feature.geometry?.coordinates ?? [0, 0];
        const type = osmTypes[properties.osm_type ?? ''] ?? 'node';
        const address = [
          [properties.housenumber, properties.street].filter(Boolean).join(' '),
          properties.locality,
          properties.district,
          properties.city,
          properties.postcode,
          properties.country,
        ].filter(Boolean).join(', ') || null;
        return {
          id: `osm:${type}/${properties.osm_id ?? ''}`,
          name: properties.name ?? '',
          kind: properties.osm_value ?? properties.osm_key ?? query,
          photoUrl: null,
          address,
          openingHours: properties.opening_hours ?? null,
          lat: coordinates[1],
          lng: coordinates[0],
          provider: 'osm',
          source: 'OpenStreetMap',
          sourceUrl: `https://www.openstreetmap.org/${type}/${properties.osm_id ?? ''}`,
        };
      })
      .filter((place) => {
        if (!geo || place.lat === null || place.lng === null) return true;
        return distanceMeters(place.lat, place.lng, geo.latitude, geo.longitude) <= 5000;
      })
      .slice(0, limit);
  } catch {
    return [];
  }
}

function normalizedName(name: string): string {
  return name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\s.-]/g, '');
}

function mergePlaces(places: Place[]): Place[] {
  const merged: Place[] = [];
  for (const place of places) {
    const existing = merged.find((candidate) => {
      if (normalizedName(candidate.name) !== normalizedName(place.name)) return false;
      if (candidate.lat === null || candidate.lng === null || place.lat === null || place.lng === null) return true;
      return distanceMeters(candidate.lat, candidate.lng, place.lat, place.lng) <= 300;
    });
    if (!existing) {
      merged.push(place);
      continue;
    }
    const primary = existing.provider === 'google' ? existing : place;
    const secondary = primary === existing ? place : existing;
    Object.assign(existing, {
      ...secondary,
      ...primary,
      openingHours: primary.openingHours ?? secondary.openingHours,
      source: primary.source === secondary.source ? primary.source : 'Google Places + OpenStreetMap',
    });
  }
  return merged;
}

async function nearbyPlaces(city: string, type: string, query: string, limit: number): Promise<Place[]> {
  const geo = await geocodeCity(city);
  const [google, photon] = await Promise.all([
    geo ? googleNearby(geo, type, limit) : Promise.resolve([]),
    photonNearby(city, query, geo, limit),
  ]);
  const nominatim = photon.length === 0 && google.length === 0
    ? await nominatimNearby(city, query, geo, limit)
    : null;
  return mergePlaces([...google, ...photon, ...(nominatim ?? [])]).slice(0, limit);
}

const THEME_SEARCH: Record<SuggestionTheme, { type: string; query: string }> = {
  musee: { type: 'museum', query: 'museum' },
  gastronomie: { type: 'restaurant', query: 'restaurant' },
  visite: { type: 'tourist_attraction', query: 'tourist attraction' },
  bateau: { type: 'tourist_attraction', query: 'boat cruise' },
  parc: { type: 'park', query: 'park' },
  shopping: { type: 'shopping_mall', query: 'shopping mall' },
  famille: { type: 'tourist_attraction', query: 'family attraction' },
  sport: { type: 'park', query: 'sports activity' },
};

export async function searchPlacesForTheme(city: string, theme: SuggestionTheme, limit = 8): Promise<Place[]> {
  const search = THEME_SEARCH[theme];
  return nearbyPlaces(city, search.type, search.query, limit);
}

export async function nearbyRestaurants(city: string, limit = 5): Promise<Place[]> {
  return nearbyPlaces(city, 'restaurant', 'restaurant', limit);
}

export async function nearbyMuseums(city: string, limit = 5): Promise<Place[]> {
  return nearbyPlaces(city, 'museum', 'museum', limit);
}
