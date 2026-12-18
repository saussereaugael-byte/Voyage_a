import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  placeToSuggestion,
  searchPlaces,
  themeFromMessage,
  type TripPlaceContext,
} from "./places.ts";

const trip: TripPlaceContext = {
  id: "trip-1",
  destination: "Paris",
  neighborhood: "Le Marais",
};

Deno.test("themeFromMessage reconnaît les demandes de lieux en français", () => {
  assertEquals(
    themeFromMessage("Je cherche un restaurant pour dîner"),
    "gastronomie",
  );
  assertEquals(themeFromMessage("Quels musées proposes-tu ?"), "musee");
  assertEquals(themeFromMessage("Une balade dans un jardin"), "parc");
  assertEquals(themeFromMessage("Alléger le planning de mardi"), null);
});

Deno.test("searchPlaces combine Google Places et OpenStreetMap sans exposer la clé", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  let googleKey: string | null = null;
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");

  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = typeof input === "string"
      ? input
      : input instanceof URL
      ? input.toString()
      : input.url;
    if (url.includes("nominatim.openstreetmap.org")) {
      return Promise.resolve(
        new Response(JSON.stringify([{ lat: "48.8566", lon: "2.3522" }])),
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
    if (url.includes("overpass-api.de")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          elements: [{
            type: "node",
            id: 42,
            lat: 48.8567,
            lon: 2.3523,
            tags: {
              name: "Café du Test",
              amenity: "cafe",
              cuisine: "française",
              opening_hours: "Mo-Fr 09:00-18:00",
            },
          }],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };

  try {
    const places = await searchPlaces(trip, "gastronomie", 8);
    assertEquals(places.length, 1);
    assertEquals(places[0].sourceName, "Google Places + OpenStreetMap");
    assertEquals(places[0].rating, 4.8);
    assertEquals(places[0].openingHours, "Mo-Fr 09:00-18:00");
    assertEquals(googleKey, "test-secret");
    assert(!JSON.stringify(places).includes("test-secret"));

    const suggestion = placeToSuggestion(places[0], trip, "gastronomie");
    assertEquals(suggestion.title, "Café du Test");
    assertEquals(suggestion.dedupe_key, "google:google-cafe");
    assertEquals(suggestion.price_level, "€€");
    assertEquals(suggestion.rating_count, 125);
    assertEquals(suggestion.opening_hours, "Mo-Fr 09:00-18:00");
    assert(suggestion.reason.includes("Le Marais"));
  } finally {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) Deno.env.delete("GOOGLE_PLACES_API_KEY");
    else Deno.env.set("GOOGLE_PLACES_API_KEY", originalKey);
  }
});
