import type { SupabaseClient } from "https://esm.sh/@supabase/supabase-js@2.120.1";

export const SUGGESTION_THEMES = [
  "musee",
  "gastronomie",
  "visite",
  "bateau",
  "parc",
  "shopping",
  "famille",
  "sport",
] as const;

export type SuggestionTheme = (typeof SUGGESTION_THEMES)[number];

export interface TripPlaceContext {
  id: string;
  destination: string;
  neighborhood: string | null;
}

export interface SuggestionInput {
  trip_id: string;
  place_id: string | null;
  dedupe_key: string;
  theme: SuggestionTheme;
  title: string;
  description: string;
  reason: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  duration_min: number | null;
  price_estimate: string | null;
  price_level: string | null;
  opening_hours: string | null;
  rating: number | null;
  rating_count: number | null;
  image_url: string | null;
  source_name: string;
  source_url: string | null;
  external_url: string | null;
  ai_documented: boolean;
}

export interface SavedSuggestion extends SuggestionInput {
  id: string;
  status: string;
  created_at: string;
  updated_at: string;
}

export interface Place {
  id: string;
  name: string;
  kind: string;
  description: string | null;
  address: string | null;
  lat: number | null;
  lng: number | null;
  openingHours: string | null;
  priceLevel: string | null;
  rating: number | null;
  ratingCount: number | null;
  source: "google" | "osm";
  sourceName: string;
  sourceUrl: string | null;
  externalUrl: string | null;
}

export interface ProviderDiagnostic {
  provider: "google" | "nominatim" | "photon";
  status: "ok" | "empty" | "not_configured" | "error";
  count: number;
  message: string | null;
}

export interface PlaceSearchResult {
  places: Place[];
  diagnostics: ProviderDiagnostic[];
}

export interface SuggestionSearchResult {
  suggestions: SavedSuggestion[];
  diagnostics: ProviderDiagnostic[];
}

interface ProviderResult {
  places: Place[];
  diagnostic: ProviderDiagnostic;
}

interface GeoPoint {
  latitude: number;
  longitude: number;
}

interface OpenMeteoResponse {
  results?: { latitude: number; longitude: number }[];
}

interface GooglePlace {
  id?: string;
  displayName?: { text?: string };
  primaryTypeDisplayName?: { text?: string };
  types?: string[];
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  rating?: number;
  userRatingCount?: number;
  priceLevel?: string;
  regularOpeningHours?: { weekdayDescriptions?: string[] };
  websiteUri?: string;
  googleMapsUri?: string;
}

interface GoogleResponse {
  places?: GooglePlace[];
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
    cuisine?: string;
    website?: string;
  };
  geometry?: { coordinates?: [number, number] };
}

interface PhotonResponse {
  features?: PhotonFeature[];
}

const THEME_LABELS: Record<SuggestionTheme, string> = {
  musee: "Musées et culture",
  gastronomie: "Gastronomie",
  visite: "Visites et monuments",
  bateau: "Bateau et croisière",
  parc: "Parcs et nature",
  shopping: "Shopping",
  famille: "Activités familiales",
  sport: "Sport et plein air",
};

const GOOGLE_TYPES: Record<SuggestionTheme, string> = {
  musee: "museum",
  gastronomie: "restaurant",
  visite: "tourist_attraction",
  bateau: "tourist_attraction",
  parc: "park",
  shopping: "shopping_mall",
  famille: "tourist_attraction",
  sport: "park",
};

const GOOGLE_QUERIES: Record<SuggestionTheme, string> = {
  musee: "musée",
  gastronomie: "restaurant",
  visite: "monument attraction touristique",
  bateau: "croisière bateau visite",
  parc: "parc jardin",
  shopping: "centre commercial marché",
  famille: "activité familiale aquarium parc de loisirs",
  sport: "activité sportive plein air",
};

const NOMINATIM_QUERIES: Record<SuggestionTheme, string> = {
  musee: "museum",
  gastronomie: "restaurant",
  visite: "tourist attraction",
  bateau: "boat cruise",
  parc: "park",
  shopping: "shopping mall",
  famille: "family attraction",
  sport: "sports activity",
};

const DEFAULT_DURATIONS: Record<SuggestionTheme, number> = {
  musee: 120,
  gastronomie: 90,
  visite: 90,
  bateau: 60,
  parc: 90,
  shopping: 90,
  famille: 150,
  sport: 90,
};

export function themeFromMessage(message: string): SuggestionTheme | null {
  const text = message.toLowerCase().normalize("NFD").replace(
    /[\u0300-\u036f]/g,
    "",
  );
  if (/restaur|manger|dejeuner|diner|brunch|gastronom|caf[e]/.test(text)) {
    return "gastronomie";
  }
  if (/musee|exposition|culture/.test(text)) return "musee";
  if (/parc|jardin|nature|randonnee/.test(text)) return "parc";
  if (/bateau|croisiere|vaporetto/.test(text)) return "bateau";
  if (/shopping|magasin|centre commercial|marche/.test(text)) return "shopping";
  if (/enfant|famille|familial|aquarium|parc de loisirs/.test(text)) {
    return "famille";
  }
  if (/sport|velo|randonnee|activite sportive/.test(text)) return "sport";
  if (
    /monument|visite|attraction|activite|a voir|que faire|sortie/.test(text)
  ) {
    return "visite";
  }
  return null;
}

export function isSuggestionTheme(value: unknown): value is SuggestionTheme {
  return typeof value === "string" &&
    SUGGESTION_THEMES.includes(value as SuggestionTheme);
}

function publicError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[clé masquée]")
    .replace(/([?&](?:key|api_key)=)[^&\s]+/gi, "$1[masquée]")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 240);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) {
    const detail = publicError(await response.text());
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ""}`);
  }
  return await response.json() as T;
}

function safeUrl(value: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

function locality(trip: TripPlaceContext): string {
  return [trip.neighborhood, trip.destination].filter(Boolean).join(", ");
}

async function geocodeOpenMeteo(place: string): Promise<GeoPoint | null> {
  try {
    const url = `https://geocoding-api.open-meteo.com/v1/search?name=${
      encodeURIComponent(place)
    }&count=1&language=fr`;
    const json = await fetchJson<OpenMeteoResponse>(url);
    if (json.results?.[0]) {
      return {
        latitude: json.results[0].latitude,
        longitude: json.results[0].longitude,
      };
    }
  } catch {
    return null;
  }
  return null;
}

async function locateTrip(trip: TripPlaceContext): Promise<GeoPoint | null> {
  const exact = await geocodeOpenMeteo(locality(trip));
  if (exact) return exact;
  return trip.neighborhood ? await geocodeOpenMeteo(trip.destination) : null;
}

function googlePriceLevel(value: string | undefined): string | null {
  const levels: Record<string, string> = {
    PRICE_LEVEL_FREE: "Gratuit",
    PRICE_LEVEL_INEXPENSIVE: "€",
    PRICE_LEVEL_MODERATE: "€€",
    PRICE_LEVEL_EXPENSIVE: "€€€",
    PRICE_LEVEL_VERY_EXPENSIVE: "€€€€",
  };
  return value ? levels[value] ?? null : null;
}

async function searchGoogle(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  geo: GeoPoint | null,
  limit: number,
): Promise<ProviderResult> {
  const apiKey = Deno.env.get("GOOGLE_PLACES_API_KEY") ??
    Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY") ?? "";
  if (!apiKey) {
    return {
      places: [],
      diagnostic: {
        provider: "google",
        status: "not_configured",
        count: 0,
        message: "Clé GOOGLE_PLACES_API_KEY non configurée dans Supabase.",
      },
    };
  }
  if (!geo) {
    return {
      places: [],
      diagnostic: {
        provider: "google",
        status: "error",
        count: 0,
        message: "Coordonnées de la destination introuvables.",
      },
    };
  }
  try {
    const json = await fetchJson<GoogleResponse>(
      "https://places.googleapis.com/v1/places:searchText",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": [
            "places.id",
            "places.displayName",
            "places.formattedAddress",
            "places.location",
            "places.googleMapsUri",
          ].join(","),
        },
        body: JSON.stringify({
          textQuery: `${GOOGLE_QUERIES[theme]} à ${locality(trip)}`,
        }),
      },
    );
    const places = (json.places ?? [])
      .filter((place) => Boolean(place.id && place.displayName?.text))
      .map((place): Place => ({
        id: `google:${place.id ?? ""}`,
        name: place.displayName?.text ?? "",
        kind: place.primaryTypeDisplayName?.text ?? place.types?.[0] ??
          THEME_LABELS[theme],
        description: null,
        address: place.formattedAddress ?? null,
        lat: typeof place.location?.latitude === "number"
          ? place.location.latitude
          : null,
        lng: typeof place.location?.longitude === "number"
          ? place.location.longitude
          : null,
        openingHours:
          place.regularOpeningHours?.weekdayDescriptions?.join(" · ") ??
            null,
        priceLevel: googlePriceLevel(place.priceLevel),
        rating: typeof place.rating === "number" ? place.rating : null,
        ratingCount: typeof place.userRatingCount === "number"
          ? place.userRatingCount
          : null,
        source: "google",
        sourceName: "Google Places",
        sourceUrl: safeUrl(place.googleMapsUri ?? null),
        externalUrl: safeUrl(place.websiteUri ?? null),
      }))
      .filter((place) =>
        place.lat === null || place.lng === null ||
        coordinatesDistanceMeters(
            place.lat,
            place.lng,
            geo.latitude,
            geo.longitude,
          ) <= 5000
      )
      .slice(0, limit);
    if (places.length === 0) {
      return await searchGoogleNearby(trip, theme, geo, limit, apiKey);
    }
    return {
      places,
      diagnostic: {
        provider: "google",
        status: places.length ? "ok" : "empty",
        count: places.length,
        message: places.length ? null : "Aucun résultat Google Places.",
      },
    };
  } catch (error) {
    if (publicError(error).startsWith("HTTP 400")) {
      return await searchGoogleNearby(trip, theme, geo, limit, apiKey);
    }
    return {
      places: [],
      diagnostic: {
        provider: "google",
        status: "error",
        count: 0,
        message: publicError(error),
      },
    };
  }
}

async function searchGoogleNearby(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  geo: GeoPoint,
  limit: number,
  apiKey: string,
): Promise<ProviderResult> {
  try {
    const json = await fetchJson<GoogleResponse>(
      "https://places.googleapis.com/v1/places:searchNearby",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": [
            "places.id",
            "places.displayName",
            "places.types",
            "places.formattedAddress",
            "places.location",
            "places.googleMapsUri",
          ].join(","),
        },
        body: JSON.stringify({
          includedTypes: [GOOGLE_TYPES[theme]],
          maxResultCount: Math.min(Math.max(limit, 1), 20),
          locationRestriction: {
            circle: { center: geo, radius: 5000 },
          },
        }),
      },
    );
    const places = (json.places ?? [])
      .filter((place) => Boolean(place.id && place.displayName?.text))
      .map((place): Place => ({
        id: `google:${place.id ?? ""}`,
        name: place.displayName?.text ?? "",
        kind: place.types?.[0] ?? THEME_LABELS[theme],
        description: null,
        address: place.formattedAddress ?? null,
        lat: typeof place.location?.latitude === "number"
          ? place.location.latitude
          : null,
        lng: typeof place.location?.longitude === "number"
          ? place.location.longitude
          : null,
        openingHours: null,
        priceLevel: null,
        rating: null,
        ratingCount: null,
        source: "google",
        sourceName: "Google Places",
        sourceUrl: safeUrl(place.googleMapsUri ?? null),
        externalUrl: null,
      }))
      .slice(0, limit);
    return {
      places,
      diagnostic: {
        provider: "google",
        status: places.length ? "ok" : "empty",
        count: places.length,
        message: places.length
          ? null
          : `Aucun résultat Google Places à proximité de ${locality(trip)}.`,
      },
    };
  } catch (error) {
    return {
      places: [],
      diagnostic: {
        provider: "google",
        status: "error",
        count: 0,
        message: publicError(error),
      },
    };
  }
}

function coordinatesDistanceMeters(
  aLat: number,
  aLng: number,
  bLat: number,
  bLng: number,
): number {
  const lat = (aLat - bLat) * 111000;
  const lng = (aLng - bLng) * 111000 * Math.cos((aLat * Math.PI) / 180);
  return Math.sqrt(lat * lat + lng * lng);
}

async function searchNominatim(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  geo: GeoPoint | null,
  limit: number,
): Promise<ProviderResult> {
  try {
    const query = `${NOMINATIM_QUERIES[theme]} near ${locality(trip)}`;
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=${
        Math.min(Math.max(limit * 2, 1), 50)
      }&addressdetails=1&extratags=1&accept-language=fr&q=${
        encodeURIComponent(query)
      }`;
    const json = await fetchJson<NominatimPlace[]>(url, {
      headers: {
        Accept: "application/json",
        "User-Agent":
          "Voyage_a/1.0 (https://github.com/saussereaugael-byte/Voyage_a)",
      },
    });
    const places = json
      .filter((place) =>
        Boolean(
          place.name && place.osm_id && place.lat && place.lon,
        )
      )
      .map((place): Place => {
        const type = place.osm_type ?? "node";
        const tags = place.extratags ?? {};
        const lat = Number(place.lat);
        const lng = Number(place.lon);
        const details = [
          tags.cuisine ? `Cuisine : ${tags.cuisine}` : null,
          tags.description ?? null,
          tags.wheelchair === "yes"
            ? "Accessibilité fauteuil roulant indiquée sur OpenStreetMap"
            : null,
        ].filter(Boolean);
        return {
          id: `osm:${type}/${place.osm_id ?? ""}`,
          name: place.name ?? "",
          kind: place.type ?? place.category ?? THEME_LABELS[theme],
          description: details.length ? details.join(" · ") : null,
          address: place.display_name ?? null,
          lat,
          lng,
          openingHours: tags.opening_hours ?? null,
          priceLevel: null,
          rating: null,
          ratingCount: null,
          source: "osm",
          sourceName: "OpenStreetMap",
          sourceUrl: safeUrl(
            `https://www.openstreetmap.org/${type}/${place.osm_id ?? ""}`,
          ),
          externalUrl: safeUrl(tags.website ?? tags["contact:website"] ?? null),
        };
      })
      .filter((place) =>
        geo === null || place.lat === null || place.lng === null ||
        coordinatesDistanceMeters(
            place.lat,
            place.lng,
            geo.latitude,
            geo.longitude,
          ) <= 5000
      )
      .slice(0, limit);
    return {
      places,
      diagnostic: {
        provider: "nominatim",
        status: places.length ? "ok" : "empty",
        count: places.length,
        message: places.length
          ? null
          : "Aucun résultat OpenStreetMap/Nominatim.",
      },
    };
  } catch (error) {
    return {
      places: [],
      diagnostic: {
        provider: "nominatim",
        status: "error",
        count: 0,
        message: publicError(error),
      },
    };
  }
}

async function searchPhoton(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  geo: GeoPoint | null,
  limit: number,
): Promise<ProviderResult> {
  try {
    const query = `${NOMINATIM_QUERIES[theme]} ${locality(trip)}`;
    const bias = geo ? `&lat=${geo.latitude}&lon=${geo.longitude}` : "";
    const url = `https://photon.komoot.io/api/?q=${
      encodeURIComponent(query)
    }&limit=${Math.min(Math.max(limit * 2, 1), 50)}&lang=fr${bias}`;
    const json = await fetchJson<PhotonResponse>(url, {
      headers: {
        Accept: "application/json",
        "User-Agent":
          "Voyage_a/1.0 (https://github.com/saussereaugael-byte/Voyage_a)",
      },
    });
    const osmTypes: Record<string, string> = {
      N: "node",
      W: "way",
      R: "relation",
    };
    const places = (json.features ?? [])
      .filter((feature) =>
        Boolean(
          feature.properties?.name && feature.properties.osm_id &&
            feature.geometry?.coordinates?.length === 2,
        )
      )
      .map((feature): Place => {
        const properties = feature.properties ?? {};
        const coordinates = feature.geometry?.coordinates ?? [0, 0];
        const type = osmTypes[properties.osm_type ?? ""] ?? "node";
        const lat = coordinates[1];
        const lng = coordinates[0];
        const address = [
          [properties.housenumber, properties.street].filter(Boolean).join(" "),
          properties.locality,
          properties.district,
          properties.city,
          properties.postcode,
          properties.country,
        ].filter(Boolean).join(", ") || null;
        const details = [
          properties.cuisine ? `Cuisine : ${properties.cuisine}` : null,
        ].filter(Boolean);
        return {
          id: `osm:${type}/${properties.osm_id ?? ""}`,
          name: properties.name ?? "",
          kind: properties.osm_value ?? properties.osm_key ??
            THEME_LABELS[theme],
          description: details.length ? details.join(" · ") : null,
          address,
          lat,
          lng,
          openingHours: properties.opening_hours ?? null,
          priceLevel: null,
          rating: null,
          ratingCount: null,
          source: "osm",
          sourceName: "OpenStreetMap",
          sourceUrl: safeUrl(
            `https://www.openstreetmap.org/${type}/${properties.osm_id ?? ""}`,
          ),
          externalUrl: safeUrl(properties.website ?? null),
        };
      })
      .filter((place) =>
        geo === null || place.lat === null || place.lng === null ||
        coordinatesDistanceMeters(
            place.lat,
            place.lng,
            geo.latitude,
            geo.longitude,
          ) <= 5000
      )
      .slice(0, limit);
    return {
      places,
      diagnostic: {
        provider: "photon",
        status: places.length ? "ok" : "empty",
        count: places.length,
        message: places.length ? null : "Aucun résultat OpenStreetMap/Photon.",
      },
    };
  } catch (error) {
    return {
      places: [],
      diagnostic: {
        provider: "photon",
        status: "error",
        count: 0,
        message: publicError(error),
      },
    };
  }
}

function normalizedName(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(
    /[\u0300-\u036f]/g,
    "",
  ).replace(/[^\p{L}\p{N}]/gu, "");
}

function distanceMeters(a: Place, b: Place): number | null {
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) {
    return null;
  }
  return coordinatesDistanceMeters(a.lat, a.lng, b.lat, b.lng);
}

function mergePlaces(places: Place[]): Place[] {
  const merged: Place[] = [];
  for (const place of places) {
    const index = merged.findIndex((candidate) => {
      if (normalizedName(candidate.name) !== normalizedName(place.name)) {
        return false;
      }
      const distance = distanceMeters(candidate, place);
      return distance === null || distance <= 300;
    });
    if (index === -1) {
      merged.push(place);
      continue;
    }
    const current = merged[index];
    const primary = current.source === "google" ? current : place;
    const secondary = primary === current ? place : current;
    const bothSources = primary.sourceName === secondary.sourceName
      ? primary.sourceName
      : "Google Places + OpenStreetMap";
    merged[index] = {
      ...secondary,
      ...primary,
      description: primary.description ?? secondary.description,
      openingHours: primary.openingHours ?? secondary.openingHours,
      externalUrl: primary.externalUrl ?? secondary.externalUrl,
      sourceName: bothSources,
    };
  }
  return merged.sort((a, b) => (b.rating ?? 0) - (a.rating ?? 0));
}

function selectPlaces(places: Place[], limit: number): Place[] {
  const googlePlaces = places.filter((place) => place.source === "google");
  const osmPlaces = places.filter((place) => place.source === "osm");
  const reservedOsm = limit >= 4 ? Math.min(2, limit - 1) : 0;
  const googleCount = Math.min(googlePlaces.length, limit - reservedOsm);
  const selectedGoogle = googlePlaces.slice(0, googleCount);
  const selectedOsm = osmPlaces.slice(0, limit - googleCount);
  const remaining = limit - selectedGoogle.length - selectedOsm.length;
  return [
    ...selectedGoogle,
    ...selectedOsm,
    ...googlePlaces.slice(googleCount, googleCount + remaining),
  ];
}

export async function searchPlacesWithDiagnostics(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<PlaceSearchResult> {
  const resultLimit = Math.max(1, limit);
  const geo = await locateTrip(trip);
  const [google, photon] = await Promise.all([
    searchGoogle(trip, theme, geo, resultLimit),
    searchPhoton(trip, theme, geo, resultLimit),
  ]);
  const needsNominatim = photon.diagnostic.status === "error" ||
    (google.places.length === 0 && photon.places.length === 0);
  const nominatim = needsNominatim
    ? await searchNominatim(trip, theme, geo, resultLimit)
    : null;
  const osmPlaces = photon.places.length
    ? photon.places
    : nominatim?.places ?? [];
  const merged = mergePlaces([...google.places, ...osmPlaces]);
  return {
    places: selectPlaces(merged, resultLimit),
    diagnostics: [
      google.diagnostic,
      photon.diagnostic,
      ...(nominatim ? [nominatim.diagnostic] : []),
    ],
  };
}

export async function searchPlaces(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<Place[]> {
  return (await searchPlacesWithDiagnostics(trip, theme, limit)).places;
}

export function placeToSuggestion(
  place: Place,
  trip: TripPlaceContext,
  theme: SuggestionTheme,
): SuggestionInput {
  const placeLocality = trip.neighborhood ?? trip.destination;
  return {
    trip_id: trip.id,
    place_id: place.id,
    dedupe_key: place.id,
    theme,
    title: place.name,
    description: place.description ??
      `${place.kind} identifié à ${placeLocality} via ${place.sourceName}.`,
    reason: `Proche de ${placeLocality} et en lien avec le thème « ${
      THEME_LABELS[theme]
    } ». Vérifiez les horaires et la disponibilité avant votre déplacement.`,
    address: place.address,
    lat: place.lat,
    lng: place.lng,
    duration_min: DEFAULT_DURATIONS[theme],
    price_estimate: null,
    price_level: place.priceLevel,
    opening_hours: place.openingHours,
    rating: place.rating,
    rating_count: place.ratingCount,
    image_url: null,
    source_name: place.sourceName,
    source_url: safeUrl(place.sourceUrl),
    external_url: safeUrl(place.externalUrl),
    ai_documented: false,
  };
}

export async function saveSuggestions(
  supabase: SupabaseClient,
  suggestions: SuggestionInput[],
): Promise<SavedSuggestion[]> {
  if (suggestions.length === 0) return [];
  const { data, error } = await supabase
    .from("suggestions")
    .upsert(
      suggestions.map((suggestion) => ({
        ...suggestion,
        updated_at: new Date().toISOString(),
      })),
      { onConflict: "trip_id,dedupe_key" },
    )
    .select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as SavedSuggestion[];
}

export async function searchAndSaveSuggestionsWithDiagnostics(
  supabase: SupabaseClient,
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<SuggestionSearchResult> {
  const result = await searchPlacesWithDiagnostics(trip, theme, limit);
  const suggestions = await saveSuggestions(
    supabase,
    result.places.map((place) => placeToSuggestion(place, trip, theme)),
  );
  return { suggestions, diagnostics: result.diagnostics };
}

export async function searchAndSaveSuggestions(
  supabase: SupabaseClient,
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<SavedSuggestion[]> {
  return (await searchAndSaveSuggestionsWithDiagnostics(
    supabase,
    trip,
    theme,
    limit,
  )).suggestions;
}
