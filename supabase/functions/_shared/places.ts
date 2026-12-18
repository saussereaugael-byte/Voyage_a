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

interface Place {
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

interface GeoPoint {
  latitude: number;
  longitude: number;
}

interface NominatimResult {
  lat?: string;
  lon?: string;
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
  currentOpeningHours?: { openNow?: boolean };
  websiteUri?: string;
  googleMapsUri?: string;
  editorialSummary?: { text?: string };
}

interface GoogleResponse {
  places?: GooglePlace[];
}

interface OsmElement {
  type?: string;
  id?: number;
  lat?: number;
  lon?: number;
  center?: { lat?: number; lon?: number };
  tags?: Record<string, string>;
}

interface OverpassResponse {
  elements?: OsmElement[];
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
  ) return "visite";
  return null;
}

export function isSuggestionTheme(value: unknown): value is SuggestionTheme {
  return typeof value === "string" &&
    SUGGESTION_THEMES.includes(value as SuggestionTheme);
}

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    ...init,
    signal: AbortSignal.timeout(25000),
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return await response.json() as T;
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

export async function geocodePlace(place: string): Promise<GeoPoint | null> {
  try {
    const url =
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=fr&q=${
        encodeURIComponent(place)
      }`;
    const json = await fetchJson<NominatimResult[]>(url, {
      headers: { "User-Agent": "Voyage_a/1.0" },
    });
    if (json?.[0]?.lat && json?.[0]?.lon) {
      return { latitude: Number(json[0].lat), longitude: Number(json[0].lon) };
    }
  } catch {
    return await geocodeOpenMeteo(place);
  }
  return await geocodeOpenMeteo(place);
}

async function locateTrip(trip: TripPlaceContext): Promise<GeoPoint | null> {
  if (trip.neighborhood) {
    const neighborhood = await geocodePlace(
      `${trip.neighborhood}, ${trip.destination}`,
    );
    if (neighborhood) return neighborhood;
  }
  return await geocodePlace(trip.destination);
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
  geo: GeoPoint,
  limit: number,
): Promise<Place[]> {
  const apiKey = Deno.env.get("GOOGLE_PLACES_API_KEY") ??
    Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY") ?? "";
  if (!apiKey) return [];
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
            "places.primaryTypeDisplayName",
            "places.types",
            "places.formattedAddress",
            "places.location",
            "places.rating",
            "places.userRatingCount",
            "places.priceLevel",
            "places.regularOpeningHours",
            "places.currentOpeningHours",
            "places.websiteUri",
            "places.googleMapsUri",
            "places.editorialSummary",
          ].join(","),
        },
        body: JSON.stringify({
          textQuery: `${GOOGLE_QUERIES[theme]} à ${
            trip.neighborhood ?? trip.destination
          }`,
          includedType: GOOGLE_TYPES[theme],
          pageSize: Math.min(Math.max(limit, 1), 20),
          languageCode: "fr",
          locationRestriction: {
            circle: { center: geo, radius: 5000 },
          },
        }),
      },
    );
    return (json.places ?? [])
      .filter((place) => Boolean(place.id && place.displayName?.text))
      .map((place): Place => ({
        id: `google:${place.id ?? ""}`,
        name: place.displayName?.text ?? "",
        kind: place.primaryTypeDisplayName?.text ?? place.types?.[0] ??
          THEME_LABELS[theme],
        description: place.editorialSummary?.text ?? null,
        address: place.formattedAddress ?? null,
        lat: typeof place.location?.latitude === "number"
          ? place.location.latitude
          : null,
        lng: typeof place.location?.longitude === "number"
          ? place.location.longitude
          : null,
        openingHours:
          place.regularOpeningHours?.weekdayDescriptions?.join(" · ") ??
            (typeof place.currentOpeningHours?.openNow === "boolean"
              ? `${
                place.currentOpeningHours.openNow ? "Ouvert" : "Fermé"
              } au moment de la recherche Google Places`
              : null),
        priceLevel: googlePriceLevel(place.priceLevel),
        rating: typeof place.rating === "number" ? place.rating : null,
        ratingCount: typeof place.userRatingCount === "number"
          ? place.userRatingCount
          : null,
        source: "google",
        sourceName: "Google Places",
        sourceUrl: place.googleMapsUri ?? null,
        externalUrl: place.websiteUri ?? null,
      }));
  } catch {
    return [];
  }
}

function overpassFilter(
  theme: SuggestionTheme,
  radius: number,
  geo: GeoPoint,
): string {
  const selectors: Record<SuggestionTheme, string[]> = {
    gastronomie: [
      'node["amenity"~"restaurant|cafe"]',
      'way["amenity"~"restaurant|cafe"]',
      'relation["amenity"~"restaurant|cafe"]',
    ],
    musee: [
      'node["tourism"="museum"]',
      'way["tourism"="museum"]',
      'relation["tourism"="museum"]',
    ],
    visite: [
      'node["tourism"~"attraction|viewpoint"]',
      'way["tourism"~"attraction|viewpoint"]',
      'relation["tourism"~"attraction|viewpoint"]',
      'node["historic"="monument"]',
      'way["historic"="monument"]',
    ],
    bateau: [
      'node["tourism"="attraction"]["boat"~"yes|cruise"]',
      'way["tourism"="attraction"]["boat"~"yes|cruise"]',
      'node["amenity"="ferry_terminal"]',
      'way["amenity"="ferry_terminal"]',
    ],
    parc: [
      'node["leisure"="park"]',
      'way["leisure"="park"]',
      'relation["leisure"="park"]',
      'way["leisure"="garden"]',
    ],
    shopping: [
      'node["shop"="mall"]',
      'way["shop"="mall"]',
      'node["amenity"="marketplace"]',
      'way["amenity"="marketplace"]',
    ],
    famille: [
      'node["tourism"~"attraction|aquarium|zoo"]',
      'way["tourism"~"attraction|aquarium|zoo"]',
      'relation["tourism"~"attraction|aquarium|zoo"]',
      'node["leisure"="playground"]',
      'way["leisure"="playground"]',
    ],
    sport: [
      'node["leisure"~"sports_centre|pitch|bike_rental"]',
      'way["leisure"~"sports_centre|pitch|bike_rental"]',
      'node["shop"="bicycle"]',
      'way["shop"="bicycle"]',
    ],
  };
  return selectors[theme]
    .map((selector) =>
      `${selector}(around:${radius},${geo.latitude},${geo.longitude});`
    )
    .join("");
}

async function searchOsm(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  geo: GeoPoint,
  limit: number,
): Promise<Place[]> {
  const query = `[out:json][timeout:25];(${
    overpassFilter(theme, 5000, geo)
  });out tags center ${Math.max(limit * 2, 10)};`;
  const endpoints = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
  ];
  for (const endpoint of endpoints) {
    try {
      const json = await fetchJson<OverpassResponse>(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
      });
      return (json.elements ?? [])
        .filter((element) =>
          Boolean(element.tags?.name && typeof element.id === "number")
        )
        .map((element): Place => {
          const tags = element.tags ?? {};
          const lat = element.lat ?? element.center?.lat ?? null;
          const lng = element.lon ?? element.center?.lon ?? null;
          const type = element.type ?? "node";
          const street = [tags["addr:housenumber"], tags["addr:street"]].filter(
            Boolean,
          ).join(" ");
          const address = tags["addr:full"] ??
            [street, tags["addr:city"] ?? trip.destination].filter(Boolean)
              .join(", ");
          const details = [
            tags.cuisine ? `Cuisine : ${tags.cuisine}` : null,
            tags.description ? tags.description : null,
            tags.wheelchair === "yes"
              ? "Accessibilité fauteuil roulant indiquée sur OpenStreetMap"
              : null,
          ].filter(Boolean);
          return {
            id: `osm:${type}/${element.id}`,
            name: tags.name,
            kind: tags.amenity ?? tags.tourism ?? tags.leisure ?? tags.shop ??
              THEME_LABELS[theme],
            description: details.length ? details.join(" · ") : null,
            address: address || null,
            lat: typeof lat === "number" ? lat : null,
            lng: typeof lng === "number" ? lng : null,
            openingHours: tags.opening_hours ?? null,
            priceLevel: null,
            rating: null,
            ratingCount: null,
            source: "osm",
            sourceName: "OpenStreetMap",
            sourceUrl: `https://www.openstreetmap.org/${type}/${element.id}`,
            externalUrl: tags.website ?? tags["contact:website"] ?? null,
          };
        })
        .slice(0, limit);
    } catch {
      continue;
    }
  }
  return [];
}

function normalizedName(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function distanceMeters(a: Place, b: Place): number | null {
  if (a.lat === null || a.lng === null || b.lat === null || b.lng === null) {
    return null;
  }
  const lat = (a.lat - b.lat) * 111000;
  const lng = (a.lng - b.lng) * 111000 * Math.cos((a.lat * Math.PI) / 180);
  return Math.sqrt(lat * lat + lng * lng);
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

export async function searchPlaces(
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<Place[]> {
  const resultLimit = Math.max(1, limit);
  const geo = await locateTrip(trip);
  if (!geo) return [];
  const [google, osm] = await Promise.all([
    searchGoogle(trip, theme, geo, resultLimit),
    searchOsm(trip, theme, geo, resultLimit),
  ]);
  const merged = mergePlaces([...google, ...osm]);
  const googlePlaces = merged.filter((place) => place.source === "google");
  const osmPlaces = merged.filter((place) => place.source === "osm");
  const reservedOsm = resultLimit >= 4 ? Math.min(2, resultLimit - 1) : 0;
  const googleCount = Math.min(googlePlaces.length, resultLimit - reservedOsm);
  const selectedGoogle = googlePlaces.slice(0, googleCount);
  const selectedOsm = osmPlaces.slice(0, resultLimit - googleCount);
  const remaining = resultLimit - selectedGoogle.length - selectedOsm.length;
  return [
    ...selectedGoogle,
    ...selectedOsm,
    ...googlePlaces.slice(googleCount, googleCount + remaining),
  ];
}

export function placeToSuggestion(
  place: Place,
  trip: TripPlaceContext,
  theme: SuggestionTheme,
): SuggestionInput {
  const locality = trip.neighborhood ?? trip.destination;
  return {
    trip_id: trip.id,
    place_id: place.id,
    dedupe_key: place.id,
    theme,
    title: place.name,
    description: place.description ??
      `${place.kind} identifié à ${locality} via ${place.sourceName}.`,
    reason: `Proche de ${locality} et en lien avec le thème « ${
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
    source_url: place.sourceUrl,
    external_url: place.externalUrl,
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
    .upsert(suggestions, { onConflict: "trip_id,dedupe_key" })
    .select("*");
  if (error) throw new Error(error.message);
  return (data ?? []) as SavedSuggestion[];
}

export async function searchAndSaveSuggestions(
  supabase: SupabaseClient,
  trip: TripPlaceContext,
  theme: SuggestionTheme,
  limit = 8,
): Promise<SavedSuggestion[]> {
  const places = await searchPlaces(trip, theme, limit);
  return await saveSuggestions(
    supabase,
    places.map((place) => placeToSuggestion(place, trip, theme)),
  );
}
