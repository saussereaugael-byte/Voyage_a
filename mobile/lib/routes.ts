import { supabase } from './supabase';
import {
  getAirportTransfer,
  type AirportTransferProfile,
} from './destination';
import type { Trip } from './types';
import { getResidencePoint } from './routeInputs';

export {
  getExcursionDepartureTime,
  getExcursionDestination,
  getExcursionRouteInput,
  getResidencePoint,
  routeDepartureTime,
} from './routeInputs';

export const ROUTE_TRAVEL_MODES = ['WALK', 'TRANSIT', 'DRIVE'] as const;
export type RouteTravelMode = (typeof ROUTE_TRAVEL_MODES)[number];

export interface TransitFare {
  amount: number;
  currencyCode: string;
}

export interface TransitRoute {
  durationMinutes: number;
  distanceMeters: number | null;
  summary: string | null;
  transitLines: string[];
  vehicleTypes: string[];
  travelMode: RouteTravelMode;
  fare: TransitFare | null;
  fareStatus: 'google_estimated' | 'operator_required';
}

export type TransitRouteResult =
  | { status: 'ok'; route: TransitRoute }
  | { status: 'unavailable'; message: string };

export type RouteOptions = Partial<Record<RouteTravelMode, TransitRouteResult>>;

export interface AirportRouteInput {
  origin: string;
  destination: string;
  transfer: AirportTransferProfile | null;
}

function record(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export function parseTransitRoute(value: unknown): TransitRoute | null {
  const input = record(value);
  if (!input || typeof input.durationMinutes !== 'number' ||
    !Number.isFinite(input.durationMinutes) || input.durationMinutes < 0) {
    return null;
  }
  const distanceMeters = typeof input.distanceMeters === 'number' &&
      Number.isFinite(input.distanceMeters) && input.distanceMeters >= 0
    ? input.distanceMeters
    : null;
  const transitLines = Array.isArray(input.transitLines)
    ? input.transitLines.filter((line): line is string => typeof line === 'string')
    : [];
  const vehicleTypes = Array.isArray(input.vehicleTypes)
    ? input.vehicleTypes.filter((type): type is string => typeof type === 'string')
    : [];
  const travelMode: RouteTravelMode =
    input.travelMode === 'DRIVE' || input.travelMode === 'WALK'
      ? input.travelMode
      : 'TRANSIT';
  const fareInput = record(input.fare);
  const fareAmount = fareInput?.amount;
  const fareCurrency = typeof fareInput?.currencyCode === 'string'
    ? fareInput.currencyCode.trim().toUpperCase()
    : '';
  const fare = typeof fareAmount === 'number' && Number.isFinite(fareAmount) &&
      fareAmount >= 0 && /^[A-Z]{3}$/.test(fareCurrency)
    ? { amount: fareAmount, currencyCode: fareCurrency }
    : null;
  return {
    durationMinutes: input.durationMinutes,
    distanceMeters,
    summary: typeof input.summary === 'string' ? input.summary : null,
    transitLines,
    vehicleTypes,
    travelMode,
    fare,
    fareStatus: fare ? 'google_estimated' : 'operator_required',
  };
}

export function getAirportRouteInput(
  trip: Pick<
    Trip,
    'destination' | 'neighborhood' | 'residence_address' | 'airport_code'
  >,
): AirportRouteInput {
  const transfer = getAirportTransfer(
    trip.destination,
    trip.neighborhood,
    trip.airport_code,
  );
  const residence = getResidencePoint(trip);
  if (transfer) {
    return {
      origin: transfer.origin,
      destination: residence || transfer.destination,
      transfer,
    };
  }
  const airport = trip.airport_code?.trim()
    ? `${trip.airport_code.trim()} Airport`
    : 'Airport';
  const origin = [airport, trip.destination].filter(Boolean).join(', ');
  return { origin, destination: residence || trip.destination, transfer: null };
}

export function formatRouteDistance(distanceMeters: number | null): string | null {
  if (distanceMeters === null) return null;
  return `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`;
}

export async function fetchRoute(
  origin: string,
  destination: string,
  travelMode: RouteTravelMode,
  departureTime?: string,
): Promise<TransitRouteResult> {
  if (!origin.trim() || !destination.trim()) {
    return { status: 'unavailable', message: 'Origine et destination requises.' };
  }
  try {
    const { data, error } = await supabase.functions.invoke('routes', {
      body: {
        origin,
        destination,
        travelMode,
        ...(departureTime ? { departureTime } : {}),
      },
    });
    if (error) {
      return {
        status: 'unavailable',
        message: 'Itinéraire indisponible. Vérifiez la configuration Google Routes ou réessayez.',
      };
    }
    const payload = record(data);
    const route = parseTransitRoute(payload?.route);
    if (!route) {
      return {
        status: 'unavailable',
        message: typeof payload?.message === 'string'
          ? payload.message
          : 'Aucun itinéraire trouvé pour ce mode de transport.',
      };
    }
    if (route.travelMode !== travelMode) {
      return {
        status: 'unavailable',
        message: 'Redéploie l’Edge Function Routes pour activer la comparaison des modes.',
      };
    }
    return { status: 'ok', route };
  } catch {
    return {
      status: 'unavailable',
      message: 'Le service d’itinéraire est momentanément inaccessible.',
    };
  }
}

export function fetchTransitRoute(
  origin: string,
  destination: string,
  departureTime?: string,
): Promise<TransitRouteResult> {
  return fetchRoute(origin, destination, 'TRANSIT', departureTime);
}

export async function fetchRouteOptions(
  origin: string,
  destination: string,
  departureTime?: string,
): Promise<RouteOptions> {
  const entries = await Promise.all(
    ROUTE_TRAVEL_MODES.map(async (mode) => {
      try {
        return [mode, await fetchRoute(origin, destination, mode, departureTime)] as const;
      } catch {
        return [mode, {
          status: 'unavailable',
          message: 'Ce mode de transport est momentanément indisponible.',
        }] as const;
      }
    }),
  );
  const options: RouteOptions = {};
  for (const [mode, result] of entries) options[mode] = result;
  return options;
}
