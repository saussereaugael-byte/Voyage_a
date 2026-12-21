export type GoogleTravelMode = "DRIVE" | "WALK" | "TRANSIT";

export interface GoogleRouteLocation {
  address?: string;
  location?: {
    latLng: {
      latitude: number;
      longitude: number;
    };
  };
}

export interface GoogleRoutesRequest {
  origin: GoogleRouteLocation;
  destination: GoogleRouteLocation;
  travelMode: GoogleTravelMode;
  computeAlternativeRoutes: false;
  languageCode: string;
  units: string;
  departureTime?: string;
}

export interface TransitFare {
  amount: number;
  currencyCode: string;
}

export interface NormalizedTransitRoute {
  durationMinutes: number;
  distanceMeters: number | null;
  summary: string | null;
  transitLines: string[];
  vehicleTypes: string[];
  travelMode: GoogleTravelMode;
  fare: TransitFare | null;
  fareStatus: "google_estimated" | "operator_required";
}

export const GOOGLE_ROUTES_FIELD_MASK =
  "routes.duration,routes.distanceMeters,routes.description,routes.legs.steps.transitDetails,routes.travelAdvisory.transitFare";

const GOOGLE_ROUTES_BASE_FIELD_MASK =
  "routes.duration,routes.distanceMeters,routes.description";

export function googleRoutesFieldMask(mode: GoogleTravelMode): string {
  return mode === "TRANSIT"
    ? GOOGLE_ROUTES_FIELD_MASK
    : GOOGLE_ROUTES_BASE_FIELD_MASK;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function cleanString(value: unknown, maxLength = 500): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.trim().slice(0, maxLength);
  return cleaned || null;
}

function coordinate(value: unknown, min: number, max: number): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= min &&
      value <= max
    ? value
    : null;
}

export function parseRouteLocation(value: unknown): GoogleRouteLocation | null {
  const address = cleanString(value);
  if (address) return { address };
  const input = record(value);
  if (!input) return null;
  const inputAddress = cleanString(input.address);
  if (inputAddress) return { address: inputAddress };
  const latitude = coordinate(input.latitude ?? input.lat, -90, 90);
  const longitude = coordinate(input.longitude ?? input.lng, -180, 180);
  if (latitude === null || longitude === null) return null;
  return { location: { latLng: { latitude, longitude } } };
}

export function buildGoogleRoutesRequest(
  value: unknown,
): GoogleRoutesRequest | null {
  const input = record(value);
  if (!input) return null;
  const origin = parseRouteLocation(input.origin);
  const destination = parseRouteLocation(input.destination);
  if (!origin || !destination) return null;
  const rawTravelMode = input.travelMode ?? input.travel_mode ?? "TRANSIT";
  if (
    typeof rawTravelMode !== "string" ||
    !["DRIVE", "WALK", "TRANSIT"].includes(rawTravelMode)
  ) {
    return null;
  }
  const travelMode = rawTravelMode as GoogleTravelMode;
  const rawDeparture = input.departureTime ?? input.departure_time;
  let departureTime: string | undefined;
  if (
    rawDeparture !== undefined && rawDeparture !== null && rawDeparture !== ""
  ) {
    if (typeof rawDeparture !== "string") return null;
    const parsed = new Date(rawDeparture);
    if (!Number.isFinite(parsed.getTime())) return null;
    departureTime = parsed.toISOString();
  }
  return {
    origin,
    destination,
    travelMode,
    computeAlternativeRoutes: false,
    languageCode: "fr",
    units: "METRIC",
    ...(departureTime ? { departureTime } : {}),
  };
}

export function parseDurationSeconds(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value !== "string") return null;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(value.trim());
  if (!match) return null;
  const seconds = Number(match[1]);
  return Number.isFinite(seconds) ? seconds : null;
}

interface ParsedTransitDetails {
  lines: string[];
  vehicleTypes: string[];
}

function parseTransitDetails(value: unknown): ParsedTransitDetails {
  const root = record(value);
  const legs = Array.isArray(root?.legs) ? root.legs : [];
  const lines = new Set<string>();
  const vehicleTypes = new Set<string>();
  for (const rawLeg of legs) {
    const leg = record(rawLeg);
    const steps = Array.isArray(leg?.steps) ? leg.steps : [];
    for (const rawStep of steps) {
      const step = record(rawStep);
      const details = record(step?.transitDetails);
      const line = record(details?.transitLine);
      if (!line) continue;
      const candidates = [line.name, line.nameShort, line.shortName];
      const agencies = Array.isArray(line.agencies)
        ? line.agencies
        : [line.agency];
      for (const rawAgency of agencies) {
        const agency = record(rawAgency);
        candidates.push(agency?.name);
      }
      for (const candidate of candidates) {
        const name = cleanString(candidate, 160);
        if (name) lines.add(name);
      }
      const vehicle = record(line.vehicle);
      const vehicleType = cleanString(vehicle?.type, 80);
      if (vehicleType) vehicleTypes.add(vehicleType);
    }
  }
  return { lines: [...lines], vehicleTypes: [...vehicleTypes] };
}

export function parseTransitFare(value: unknown): TransitFare | null {
  const money = record(value);
  if (!money) return null;
  const rawCurrencyCode = cleanString(money.currencyCode, 10);
  const currencyCode = rawCurrencyCode && /^[a-zA-Z]{3}$/.test(rawCurrencyCode)
    ? rawCurrencyCode.toUpperCase()
    : null;
  const units = typeof money.units === "string"
    ? Number(money.units)
    : money.units;
  const nanos = typeof money.nanos === "number" ? money.nanos : 0;
  if (
    !currencyCode || typeof units !== "number" || !Number.isFinite(units) ||
    !Number.isFinite(nanos)
  ) {
    return null;
  }
  const amount = units + nanos / 1_000_000_000;
  if (!Number.isFinite(amount) || amount < 0) return null;
  return { amount, currencyCode };
}

export function parseGoogleTransitRoute(
  value: unknown,
  travelMode: GoogleTravelMode = "TRANSIT",
): NormalizedTransitRoute | null {
  const payload = record(value);
  const routes = Array.isArray(payload?.routes) ? payload.routes : [];
  const route = record(routes[0]);
  if (!route) return null;
  const durationSeconds = parseDurationSeconds(route.duration);
  if (durationSeconds === null) return null;
  const distance = typeof route.distanceMeters === "number" &&
      Number.isFinite(route.distanceMeters) && route.distanceMeters >= 0
    ? route.distanceMeters
    : null;
  const details = parseTransitDetails(route);
  const lines = details.lines;
  const description = cleanString(route.description, 300);
  const advisory = record(route.travelAdvisory) ??
    record(route.travel_advisory);
  const fare = parseTransitFare(advisory?.transitFare);
  return {
    durationMinutes: Math.round(durationSeconds / 60),
    distanceMeters: distance,
    summary: description ?? (lines.length > 0 ? lines.join(" · ") : null),
    transitLines: lines,
    vehicleTypes: details.vehicleTypes,
    travelMode,
    fare,
    fareStatus: fare ? "google_estimated" : "operator_required",
  };
}

export function googleRoutesErrorMessage(status: number): string {
  if (status === 400) {
    return "Google Routes a refusé les paramètres de cet itinéraire.";
  }
  if (status === 401 || status === 403) {
    return "Accès à Google Routes refusé ; vérifiez la clé et l’API activée.";
  }
  if (status === 429) {
    return "La limite d’appels Google Routes est atteinte ; réessayez plus tard.";
  }
  return "Google Routes n’a pas pu calculer cet itinéraire.";
}
