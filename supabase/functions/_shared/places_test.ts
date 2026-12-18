import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  placeToSuggestion,
  searchPlacesWithDiagnostics,
  themeFromMessage,
  type TripPlaceContext,
} from "./places.ts";

const trip: TripPlaceContext = {
  id: "trip-1",
  destination: "Paris",
  neighborhood: "Le Marais",
};

function restoreKey(name: string, value: string | undefined) {
  if (value === undefined) Deno.env.delete(name);
  else Deno.env.set(name, value);
}

function requestUrl(input: string | URL | Request): string {
  return typeof input === "string"
    ? input
    : input instanceof URL
    ? input.toString()
    : input.url;
}

Deno.test("themeFromMessage reconnaît les demandes de lieux en français", () => {
  assertEquals(
    themeFromMessage("Je cherche un restaurant pour dîner"),
    "gastronomie",
  );
  assertEquals(themeFromMessage("Quels musées proposes-tu ?"), "musee");
  assertEquals(themeFromMessage("Une balade dans un jardin"), "parc");
  assertEquals(themeFromMessage("Alléger le planning de mardi"), null);
});

Deno.test("searchPlaces combine Google Places et Nominatim sans exposer la clé", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  let googleKey: string | null = null;
  let nominatimUrl = "";
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  Deno.env.delete("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");

  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          results: [{ latitude: 48.8566, longitude: 2.3522 }],
        })),
      );
    }
    if (url.includes("places.googleapis.com")) {
      googleKey = new Headers(init?.headers).get("X-Goog-Api-Key");
      return Promise.resolve(
        new Response(JSON.stringify({
          places: [{
            id: "google-cafe",
            displayName: { text: "Café du Test" },
            primaryTypeDisplayName: { text: "Café" },
            formattedAddress: "1 rue du Test, Paris",
            location: { latitude: 48.8566, longitude: 2.3522 },
            rating: 4.8,
            userRatingCount: 125,
            priceLevel: "PRICE_LEVEL_MODERATE",
            websiteUri: "https://cafe.example",
            googleMapsUri: "https://maps.google.com/?cid=cafe",
          }],
        })),
      );
    }
    if (url.includes("nominatim.openstreetmap.org")) {
      nominatimUrl = url;
      return Promise.resolve(
        new Response(JSON.stringify([{
          osm_type: "node",
          osm_id: 42,
          lat: "48.8567",
          lon: "2.3523",
          category: "amenity",
          type: "cafe",
          name: "Café du Test",
          display_name: "Café du Test, Paris",
          extratags: {
            cuisine: "française",
            opening_hours: "Mo-Fr 09:00-18:00",
          },
        }])),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    const places = result.places;
    assertEquals(places.length, 1);
    assertEquals(places[0].sourceName, "Google Places + OpenStreetMap");
    assertEquals(places[0].rating, 4.8);
    assertEquals(places[0].openingHours, "Mo-Fr 09:00-18:00");
    assertEquals(googleKey, "test-secret");
    assert(
      decodeURIComponent(nominatimUrl).includes(
        "restaurant near Le Marais, Paris",
      ),
    );
    assertEquals(result.diagnostics.map((diagnostic) => diagnostic.status), [
      "ok",
      "ok",
    ]);
    assert(!JSON.stringify(result).includes("test-secret"));

    const suggestion = placeToSuggestion(places[0], trip, "gastronomie");
    assertEquals(suggestion.title, "Café du Test");
    assertEquals(suggestion.dedupe_key, "google:google-cafe");
    assertEquals(suggestion.price_level, "€€");
    assertEquals(suggestion.rating_count, 125);
    assertEquals(suggestion.opening_hours, "Mo-Fr 09:00-18:00");
    assert(suggestion.reason.includes("Le Marais"));
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
    restoreKey("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", originalPublicKey);
  }
});

Deno.test("searchPlaces documente une clé Google absente et une erreur Nominatim", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  Deno.env.delete("GOOGLE_PLACES_API_KEY");
  Deno.env.delete("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");

  globalThis.fetch = (input: string | URL | Request): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          results: [{ latitude: 48.8566, longitude: 2.3522 }],
        })),
      );
    }
    if (url.includes("nominatim.openstreetmap.org")) {
      return Promise.resolve(new Response("service busy", { status: 502 }));
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places, []);
    assertEquals(result.diagnostics[0].status, "not_configured");
    assertEquals(result.diagnostics[1].status, "error");
    assert(result.diagnostics[1].message?.includes("HTTP 502"));
    assert(result.diagnostics[1].message?.includes("service busy"));
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
    restoreKey("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", originalPublicKey);
  }
});

Deno.test("searchPlaces masque une clé présente dans une erreur Google", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  Deno.env.delete("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");

  globalThis.fetch = (input: string | URL | Request): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          results: [{ latitude: 48.8566, longitude: 2.3522 }],
        })),
      );
    }
    if (url.includes("places.googleapis.com")) {
      return Promise.resolve(
        new Response("https://invalid.example?key=test-secret", {
          status: 403,
        }),
      );
    }
    if (url.includes("nominatim.openstreetmap.org")) {
      return Promise.resolve(new Response(JSON.stringify([])));
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.diagnostics[0].status, "error");
    assert(result.diagnostics[0].message?.includes("HTTP 403"));
    assert(result.diagnostics[0].message?.includes("[masquée]"));
    assert(!JSON.stringify(result).includes("test-secret"));
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
    restoreKey("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", originalPublicKey);
  }
});
