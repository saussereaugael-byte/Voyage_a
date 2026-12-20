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
  excursion_destination?: string | null;
  excursion_neighborhood?: string | null;
}

export interface SuggestionInput {
  trip_id: string;
  excursion_id?: string | null;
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
  provider: "google";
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

function cleanPlace(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

export function excursionDestination(trip: TripPlaceContext): string {
  return cleanPlace(trip.excursion_destination) ?? trip.destination;
}

export function excursionNeighborhood(
  trip: TripPlaceContext,
): string | null {
  return cleanPlace(trip.excursion_neighborhood) ??
    cleanPlace(trip.neighborhood);
}

export function tripLocality(trip: TripPlaceContext): string {
  return [excursionNeighborhood(trip), excursionDestination(trip)]
    .filter(Boolean)
    .join(", ");
}

export function tripAreaName(trip: TripPlaceContext): string {
  return excursionNeighborhood(trip) ?? excursionDestination(trip);
}

async function geocodeOpenMeteo(place: string): Promise<GeoPoint | null> {
  const parts = place.split(",").map((part) => part.trim()).filter(Boolean);
  const candidates = [
    ...new Set([
      place,
      ...(parts.length > 2 ? parts.slice(0, -2) : parts.slice(0, -1)),
      parts.length > 1 ? parts.slice(-2).join(", ") : null,
      ...parts,
    ]),
  ].filter((candidate): candidate is string => Boolean(candidate));
  for (const candidate of candidates) {
    try {
      const url = `https://geocoding-api.open-meteo.com/v1/search?name=${
        encodeURIComponent(candidate)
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
  }
  return null;
}

async function locateTrip(trip: TripPlaceContext): Promise<GeoPoint | null> {
  const exact = await geocodeOpenMeteo(tripLocality(trip));
  if (exact) return exact;
  return excursionNeighborhood(trip)
    ? await geocodeOpenMeteo(excursionDestination(trip))
    : null;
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
          textQuery: `${GOOGLE_QUERIES[theme]} à ${tripLocality(trip)}`,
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
          : `Aucun résultat Google Places à proximité de ${
            tripLocality(trip)
          }.`,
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

const LOCATION_TYPES = new Set([
  "neighborhood",
  "sublocality",
  "sublocality_level_1",
  "locality",
  "administrative_area_level_1",
  "administrative_area_level_2",
  "city",
  "town",
  "village",
  "borough",
  "postal_town",
  "island",
]);

function normalizedLocation(value: string): string {
  return value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export async function searchNearbyLocations(
  trip: TripPlaceContext,
  limit = 6,
): Promise<PlaceSearchResult> {
  const apiKey = Deno.env.get("GOOGLE_PLACES_API_KEY") ??
    Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY") ?? "";
  if (!apiKey) {
    return {
      places: [],
      diagnostics: [{
        provider: "google",
        status: "not_configured",
        count: 0,
        message: "Clé GOOGLE_PLACES_API_KEY non configurée dans Supabase.",
      }],
    };
  }
  const geo = await locateTrip(trip);
  const queries = [
    `quartiers et villes à proximité de ${tripLocality(trip)}`,
    `villes et villages près de ${excursionDestination(trip)}`,
  ];
  try {
    for (const textQuery of queries) {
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
              "places.types",
              "places.formattedAddress",
              "places.location",
              "places.googleMapsUri",
            ].join(","),
          },
          body: JSON.stringify({ textQuery }),
        },
      );
      const currentArea = normalizedLocation(tripAreaName(trip));
      const places = (json.places ?? [])
        .filter((place) =>
          Boolean(place.id && place.displayName?.text) &&
          place.types?.some((type) => LOCATION_TYPES.has(type))
        )
        .filter((place) =>
          normalizedLocation(place.displayName?.text ?? "") !== currentArea
        )
        .filter((place) => {
          if (
            !geo || typeof place.location?.latitude !== "number" ||
            typeof place.location.longitude !== "number"
          ) return false;
          return coordinatesDistanceMeters(
            place.location.latitude,
            place.location.longitude,
            geo.latitude,
            geo.longitude,
          ) <= 25000;
        })
        .map((place): Place => ({
          id: `google:${place.id ?? ""}`,
          name: place.displayName?.text ?? "",
          kind: place.types?.find((type) => LOCATION_TYPES.has(type)) ?? "zone",
          description: "Zone géographique proposée par Google Places.",
          address: place.formattedAddress ?? null,
          lat: place.location?.latitude ?? null,
          lng: place.location?.longitude ?? null,
          openingHours: null,
          priceLevel: null,
          rating: null,
          ratingCount: null,
          source: "google",
          sourceName: "Google Places",
          sourceUrl: safeUrl(place.googleMapsUri ?? null),
          externalUrl: null,
        }))
        .slice(0, Math.max(1, limit));
      if (places.length > 0) {
        return {
          places,
          diagnostics: [{
            provider: "google",
            status: "ok",
            count: places.length,
            message: null,
          }],
        };
      }
    }
    return {
      places: [],
      diagnostics: [{
        provider: "google",
        status: "empty",
        count: 0,
        message: "Aucun quartier ou ville proche trouvé.",
      }],
    };
  } catch (error) {
    return {
      places: [],
      diagnostics: [{
        provider: "google",
        status: "error",
        count: 0,
        message: publicError(error),
      }],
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

export async function searchPlacesWithDiagnostics(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<PlaceSearchResult> {
  const resultLimit = Math.max(1, limit);
  const geo = await locateTrip(trip);
  const google = await searchGoogle(trip, theme, geo, resultLimit);
  return {
    places: google.places.slice(0, resultLimit),
    diagnostics: [google.diagnostic],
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
  excursionId: string | null = null,
): SuggestionInput {
  const placeLocality = tripAreaName(trip);
  return {
    trip_id: trip.id,
    excursion_id: excursionId,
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
        excursion_id: suggestion.excursion_id ?? null,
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
