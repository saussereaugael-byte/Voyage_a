import { supabase } from './supabase';
import {
  getAirportTransfer,
  type AirportTransferProfile,
} from './destination';
import type { Trip } from './types';

export interface TransitFare {
  amount: number;
  currencyCode: string;
}

export interface TransitRoute {
  durationMinutes: number;
  distanceMeters: number | null;
  summary: string | null;
  transitLines: string[];
  fare: TransitFare | null;
  fareStatus: 'google_estimated' | 'operator_required';
}

export type TransitRouteResult =
  | { status: 'ok'; route: TransitRoute }
  | { status: 'unavailable'; message: string };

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
    fare,
    fareStatus: fare ? 'google_estimated' : 'operator_required',
  };
}

export function getAirportRouteInput(
  trip: Pick<Trip, 'destination' | 'neighborhood' | 'airport_code'>,
): AirportRouteInput {
  const transfer = getAirportTransfer(
    trip.destination,
    trip.neighborhood,
    trip.airport_code,
  );
  if (transfer) {
    return { origin: transfer.origin, destination: transfer.destination, transfer };
  }
  const airport = trip.airport_code?.trim()
    ? `${trip.airport_code.trim()} Airport`
    : 'Airport';
  const origin = [airport, trip.destination].filter(Boolean).join(', ');
  const destination = trip.neighborhood?.trim()
    ? `${trip.neighborhood.trim()}, ${trip.destination}`
    : trip.destination;
  return { origin, destination, transfer: null };
}

export function routeDepartureTime(value: string | null | undefined): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= Date.now()) {
    return undefined;
  }
  return date.toISOString();
}

export async function fetchTransitRoute(
  origin: string,
  destination: string,
  departureTime?: string,
): Promise<TransitRouteResult> {
  if (!origin.trim() || !destination.trim()) {
    return { status: 'unavailable', message: 'Origine et destination requises.' };
  }
  try {
    const { data, error } = await supabase.functions.invoke('routes', {
      body: { origin, destination, ...(departureTime ? { departureTime } : {}) },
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
          : 'Aucun itinéraire de transport en commun trouvé.',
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
