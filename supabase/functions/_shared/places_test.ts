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

Deno.test("searchPlaces combine Google Places et Photon sans exposer la clé", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  let googleKey: string | null = null;
  let googlePayload: Record<string, unknown> = {};
  let googleFieldMask: string | null = null;
  let photonUrl = "";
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
      googleFieldMask = new Headers(init?.headers).get("X-Goog-FieldMask");
      googlePayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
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
    if (url.includes("photon.komoot.io")) {
      photonUrl = url;
      return Promise.resolve(
        new Response(JSON.stringify({
          features: [{
            properties: {
              osm_type: "N",
              osm_id: 42,
              osm_key: "amenity",
              osm_value: "cafe",
              name: "Café du Test",
              street: "Rue du Test",
              city: "Paris",
              opening_hours: "Mo-Fr 09:00-18:00",
              cuisine: "française",
            },
            geometry: { coordinates: [2.3523, 48.8567] },
          }],
        })),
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
    assertEquals(Object.keys(googlePayload), ["textQuery"]);
    assertEquals(
      googleFieldMask,
      "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri",
    );
    assert(
      decodeURIComponent(photonUrl).includes(
        "restaurant Le Marais, Paris",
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

Deno.test("searchPlaces utilise Photon sans appeler Nominatim quand il répond", async () => {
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
    if (url.includes("photon.komoot.io")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          features: [{
            properties: {
              osm_type: "N",
              osm_id: 42,
              osm_key: "amenity",
              osm_value: "restaurant",
              name: "Café Photon",
              street: "Rue du Test",
              city: "Paris",
            },
            geometry: { coordinates: [2.3523, 48.8567] },
          }],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places.length, 1);
    assertEquals(result.places[0].name, "Café Photon");
    assertEquals(result.diagnostics.map((diagnostic) => diagnostic.status), [
      "not_configured",
      "ok",
    ]);
    assertEquals(result.diagnostics[1].provider, "photon");
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
    restoreKey("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", originalPublicKey);
  }
});

Deno.test("searchPlaces utilise Google Nearby si la recherche texte est vide", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  let nearbyPayload: Record<string, unknown> = {};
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
    if (url.includes("places:searchText")) {
      return Promise.resolve(new Response(JSON.stringify({ places: [] })));
    }
    if (url.includes("places:searchNearby")) {
      nearbyPayload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      return Promise.resolve(
        new Response(JSON.stringify({
          places: [{
            id: "nearby-cafe",
            displayName: { text: "Café Nearby" },
            types: ["cafe"],
            formattedAddress: "1 rue du Test, Paris",
            location: { latitude: 48.8566, longitude: 2.3522 },
          }],
        })),
      );
    }
    if (url.includes("photon.komoot.io")) {
      return Promise.resolve(new Response(JSON.stringify({ features: [] })));
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places.length, 1);
    assertEquals(result.places[0].name, "Café Nearby");
    assertEquals(result.diagnostics[0].status, "ok");
    assertEquals(nearbyPayload.includedTypes, ["restaurant"]);
    assert(nearbyPayload.locationRestriction !== undefined);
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
    if (url.includes("photon.komoot.io")) {
      return Promise.resolve(new Response(JSON.stringify({ features: [] })));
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
