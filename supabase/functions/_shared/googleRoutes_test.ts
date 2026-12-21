import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  buildGoogleRoutesRequest,
  googleRoutesErrorMessage,
  googleRoutesFieldMask,
  parseDurationSeconds,
  parseGoogleTransitRoute,
  parseRouteLocation,
  parseTransitFare,
} from "./googleRoutes.ts";

Deno.test("construit une requête Routes TRANSIT avec des adresses", () => {
  const request = buildGoogleRoutesRequest({
    origin: "  Aéroport VCE  ",
    destination: { address: "Cannaregio, Venise" },
    departureTime: "2026-12-25T10:30:00+01:00",
  });
  assert(request);
  assertEquals(request.origin, { address: "Aéroport VCE" });
  assertEquals(request.destination, { address: "Cannaregio, Venise" });
  assertEquals(request.travelMode, "TRANSIT");
  assertEquals(request.departureTime, "2026-12-25T09:30:00.000Z");
  assertEquals(request.computeAlternativeRoutes, false);
});

Deno.test("accepte les modes marche et voiture avec un field mask adapté", () => {
  for (const travelMode of ["WALK", "DRIVE"] as const) {
    const request = buildGoogleRoutesRequest({
      origin: "Cannaregio, Venise",
      destination: "Burano",
      travelMode,
    });
    assert(request);
    assertEquals(request.travelMode, travelMode);
    assert(!googleRoutesFieldMask(travelMode).includes("transitDetails"));
  }
  assert(googleRoutesFieldMask("TRANSIT").includes("transitDetails"));
  assertEquals(
    buildGoogleRoutesRequest({
      origin: "A",
      destination: "B",
      travelMode: "BICYCLE",
    }),
    null,
  );
});

Deno.test("accepte des coordonnées et refuse les entrées invalides", () => {
  assertEquals(parseRouteLocation({ lat: 45.44, lng: 12.33 }), {
    location: { latLng: { latitude: 45.44, longitude: 12.33 } },
  });
  assertEquals(parseRouteLocation({ latitude: 91, longitude: 12 }), null);
  assertEquals(buildGoogleRoutesRequest({ origin: "A" }), null);
  assertEquals(
    buildGoogleRoutesRequest({
      origin: "A",
      destination: "B",
      departureTime: "not-a-date",
    }),
    null,
  );
});

Deno.test("normalise la durée, les lignes de transport et le tarif fourni", () => {
  assertEquals(parseDurationSeconds("3723s"), 3723);
  assertEquals(parseDurationSeconds("1h 2min"), null);
  const route = parseGoogleTransitRoute({
    routes: [{
      duration: "3723s",
      distanceMeters: 12345,
      description: "Vaporetto puis marche",
      travelAdvisory: {
        transitFare: { currencyCode: "EUR", units: "18", nanos: 500000000 },
      },
      legs: [{
        steps: [{
          transitDetails: {
            transitLine: {
              name: "Vaporetto",
              nameShort: "1",
              agencies: [{ name: "ACTV" }],
              vehicle: { type: "FERRY" },
            },
          },
        }],
      }],
    }],
  });
  assert(route);
  assertEquals(route.durationMinutes, 62);
  assertEquals(route.distanceMeters, 12345);
  assertEquals(route.summary, "Vaporetto puis marche");
  assertEquals(route.transitLines, ["Vaporetto", "1", "ACTV"]);
  assertEquals(route.vehicleTypes, ["FERRY"]);
  assertEquals(route.travelMode, "TRANSIT");
  assertEquals(route.fare, { amount: 18.5, currencyCode: "EUR" });
  assertEquals(route.fareStatus, "google_estimated");
});

Deno.test("conserve le mode demande dans la réponse normalisée", () => {
  const route = parseGoogleTransitRoute({
    routes: [{ duration: "600s", distanceMeters: 1000 }],
  }, "DRIVE");
  assert(route);
  assertEquals(route.travelMode, "DRIVE");
  assertEquals(route.durationMinutes, 10);
  assertEquals(route.vehicleTypes, []);
});

Deno.test("refuse une réponse sans itinéraire exploitable", () => {
  assertEquals(parseGoogleTransitRoute({ routes: [] }), null);
  assertEquals(
    parseGoogleTransitRoute({ routes: [{ distanceMeters: 10 }] }),
    null,
  );
  assertEquals(parseGoogleTransitRoute(null), null);
});

Deno.test("conserve le repli opérateur quand Google ne fournit pas de tarif", () => {
  const route = parseGoogleTransitRoute({ routes: [{ duration: "60s" }] });
  assert(route);
  assertEquals(route.fare, null);
  assertEquals(route.fareStatus, "operator_required");
  assertEquals(parseTransitFare({ currencyCode: "EUR", units: "18" }), {
    amount: 18,
    currencyCode: "EUR",
  });
  assertEquals(parseTransitFare({ currencyCode: "EUR" }), null);
});

Deno.test("les erreurs Routes restent explicites et ne contiennent pas de secret", () => {
  assert(googleRoutesErrorMessage(403).includes("Accès"));
  assert(googleRoutesErrorMessage(429).includes("limite"));
  assert(!googleRoutesErrorMessage(500).includes("API key"));
});
