import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  placeToSuggestion,
  searchNearbyLocations,
  searchPlacesWithDiagnostics,
  themeFromMessage,
  tripLocality,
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

function geoResponse(): Promise<Response> {
  return Promise.resolve(
    new Response(JSON.stringify({
      results: [{ latitude: 48.8566, longitude: 2.3522 }],
    })),
  );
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

Deno.test("tripLocality utilise la zone d’excursion sans modifier le séjour", () => {
  assertEquals(tripLocality(trip), "Le Marais, Paris");
  assertEquals(
    tripLocality({
      ...trip,
      destination: "Venise, Italie",
      neighborhood: "Cannaregio",
      excursion_destination: "Venise, Italie",
      excursion_neighborhood: "Burano",
    }),
    "Burano, Venise, Italie",
  );
  assertEquals(
    tripLocality({
      ...trip,
      excursion_destination: " ",
      excursion_neighborhood: "",
    }),
    "Le Marais, Paris",
  );
});

Deno.test("searchNearbyLocations accepte les zones proches et exclut les restaurants", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  let textQuery = "";
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          results: [{ latitude: 45.43713, longitude: 12.33265 }],
        })),
      );
    }
    if (url.includes("places:searchText")) {
      textQuery =
        (JSON.parse(String(init?.body)) as { textQuery: string }).textQuery;
      return Promise.resolve(
        new Response(JSON.stringify({
          places: [
            {
              id: "burano",
              displayName: { text: "Burano" },
              types: ["island", "political"],
              formattedAddress: "Burano, Venise, Italie",
              location: { latitude: 45.48548, longitude: 12.41696 },
            },
            {
              id: "restaurant",
              displayName: { text: "Restaurant du Test" },
              types: ["restaurant"],
              location: { latitude: 45.437, longitude: 12.333 },
            },
          ],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchNearbyLocations({
      ...trip,
      destination: "Venise, Italie",
      neighborhood: "Cannaregio",
    });
    assertEquals(result.places.length, 1);
    assertEquals(result.places[0].name, "Burano");
    assert(textQuery.includes("Cannaregio, Venise, Italie"));
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
  }
});

Deno.test("searchPlaces utilise uniquement Google Texte avec un payload minimal", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  const originalPublicKey = Deno.env.get("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  let payload: Record<string, unknown> = {};
  let fieldMask: string | null = null;
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  Deno.env.delete("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY");
  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) return geoResponse();
    if (url.includes("places:searchText")) {
      payload = JSON.parse(String(init?.body)) as Record<string, unknown>;
      fieldMask = new Headers(init?.headers).get("X-Goog-FieldMask");
      return Promise.resolve(
        new Response(JSON.stringify({
          places: [{
            id: "google-cafe",
            displayName: { text: "Café du Test" },
            formattedAddress: "1 rue du Test, Paris",
            location: { latitude: 48.8566, longitude: 2.3522 },
            rating: 4.8,
            userRatingCount: 125,
            priceLevel: "PRICE_LEVEL_MODERATE",
            regularOpeningHours: {
              weekdayDescriptions: ["Lundi : 09:00-18:00"],
            },
            googleMapsUri: "https://maps.google.com/?cid=cafe",
          }],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places.length, 1);
    assertEquals(result.places[0].sourceName, "Google Places");
    assertEquals(result.diagnostics.length, 1);
    assertEquals(result.diagnostics[0].provider, "google");
    assertEquals(Object.keys(payload), ["textQuery"]);
    assertEquals(
      fieldMask,
      "places.id,places.displayName,places.formattedAddress,places.location,places.googleMapsUri",
    );
    assert(!JSON.stringify(result).includes("test-secret"));
    const suggestion = placeToSuggestion(result.places[0], trip, "gastronomie");
    assertEquals(suggestion.price_level, "€€");
    assertEquals(suggestion.rating_count, 125);
    assertEquals(suggestion.excursion_id, null);
    assertEquals(
      placeToSuggestion(
        result.places[0],
        trip,
        "gastronomie",
        "excursion-burano",
      ).excursion_id,
      "excursion-burano",
    );
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
    restoreKey("EXPO_PUBLIC_GOOGLE_PLACES_API_KEY", originalPublicKey);
  }
});

Deno.test("searchPlaces utilise Google Nearby si la recherche texte est vide", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  let nearbyPayload: Record<string, unknown> = {};
  globalThis.fetch = (
    input: string | URL | Request,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) return geoResponse();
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
            location: { latitude: 48.8566, longitude: 2.3522 },
          }],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places.length, 1);
    assertEquals(result.places[0].name, "Café Nearby");
    assertEquals(nearbyPayload.includedTypes, ["restaurant"]);
    assert(nearbyPayload.locationRestriction !== undefined);
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
  }
});

Deno.test("searchPlaces utilise Google Nearby après un HTTP 400 texte", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  globalThis.fetch = (input: string | URL | Request): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) return geoResponse();
    if (url.includes("places:searchText")) {
      return Promise.resolve(
        new Response("Invalid JSON payload", { status: 400 }),
      );
    }
    if (url.includes("places:searchNearby")) {
      return Promise.resolve(
        new Response(JSON.stringify({
          places: [{ id: "nearby-cafe", displayName: { text: "Café Nearby" } }],
        })),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places.length, 1);
    assertEquals(result.diagnostics[0].status, "ok");
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
  }
});

Deno.test("searchPlaces retourne un diagnostic Google sans appeler OpenStreetMap", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  globalThis.fetch = (input: string | URL | Request): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) return geoResponse();
    if (
      url.includes("places:searchText") || url.includes("places:searchNearby")
    ) {
      return Promise.resolve(new Response(JSON.stringify({ places: [] })));
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.places, []);
    assertEquals(result.diagnostics.length, 1);
    assertEquals(result.diagnostics[0].status, "empty");
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
  }
});

Deno.test("searchPlaces masque une clé présente dans une erreur Google", async () => {
  const originalFetch = globalThis.fetch;
  const originalKey = Deno.env.get("GOOGLE_PLACES_API_KEY");
  Deno.env.set("GOOGLE_PLACES_API_KEY", "test-secret");
  globalThis.fetch = (input: string | URL | Request): Promise<Response> => {
    const url = requestUrl(input);
    if (url.includes("geocoding-api.open-meteo.com")) return geoResponse();
    if (url.includes("places:searchText")) {
      return Promise.resolve(
        new Response("https://invalid.example?key=test-secret", {
          status: 403,
        }),
      );
    }
    return Promise.reject(new Error(`Unexpected URL: ${url}`));
  };
  try {
    const result = await searchPlacesWithDiagnostics(trip, "gastronomie", 8);
    assertEquals(result.diagnostics[0].status, "error");
    assert(result.diagnostics[0].message?.includes("[masquée]"));
    assert(!JSON.stringify(result).includes("test-secret"));
  } finally {
    globalThis.fetch = originalFetch;
    restoreKey("GOOGLE_PLACES_API_KEY", originalKey);
  }
});
