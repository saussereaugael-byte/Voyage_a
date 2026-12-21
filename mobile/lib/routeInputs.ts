import type { Excursion, Trip } from './types';

export interface ExcursionRouteInput {
  origin: string;
  destination: string;
  departureTime?: string;
}

type ResidenceTrip = Pick<
  Trip,
  'destination' | 'neighborhood' | 'residence_address' | 'departure_datetime'
>;
type ExcursionRoute = Pick<
  Excursion,
  'destination' | 'neighborhood' | 'day_index' | 'start_time'
>;

function clean(value: string | null | undefined): string {
  return value?.trim() ?? '';
}

function locality(
  neighborhood: string | null | undefined,
  destination: string | null | undefined,
): string {
  const area = clean(neighborhood);
  const place = clean(destination);
  if (!area) return place;
  if (!place) return area;
  return area.toLowerCase() === place.toLowerCase()
    ? place
    : `${area}, ${place}`;
}

export function getResidencePoint(
  trip: Pick<Trip, 'destination' | 'neighborhood' | 'residence_address'>,
): string {
  const address = clean(trip.residence_address);
  if (address) return address;
  return clean(trip.destination)
    ? locality(trip.neighborhood, trip.destination)
    : '';
}

export function getExcursionDestination(
  excursion: Pick<Excursion, 'destination' | 'neighborhood'>,
): string {
  return clean(excursion.destination)
    ? locality(excursion.neighborhood, excursion.destination)
    : '';
}

export function routeDepartureTime(
  value: string | null | undefined,
  now = Date.now(),
): string | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (!Number.isFinite(date.getTime()) || date.getTime() <= now) {
    return undefined;
  }
  return date.toISOString();
}

export function getExcursionDepartureTime(
  trip: Pick<Trip, 'departure_datetime'>,
  excursion: Pick<Excursion, 'day_index' | 'start_time'>,
  now = Date.now(),
): string | undefined {
  const startValue = trip.departure_datetime;
  const dayIndex = excursion.day_index;
  if (
    !startValue || dayIndex === null || !Number.isInteger(dayIndex) ||
    dayIndex < 0 || dayIndex > 366
  ) {
    return undefined;
  }
  const time = /^([01]\d|2[0-3]):([0-5]\d)/.exec(excursion.start_time ?? '');
  if (!time) return undefined;
  const start = new Date(startValue);
  if (!Number.isFinite(start.getTime())) return undefined;
  const departure = new Date(start);
  departure.setDate(start.getDate() + dayIndex);
  departure.setHours(Number(time[1]), Number(time[2]), 0, 0);
  return routeDepartureTime(departure.toISOString(), now);
}

export function getExcursionRouteInput(
  trip: ResidenceTrip,
  excursion: ExcursionRoute,
  now = Date.now(),
): ExcursionRouteInput | null {
  const origin = getResidencePoint(trip);
  const destination = getExcursionDestination(excursion);
  if (!origin || !destination) return null;
  const departureTime = getExcursionDepartureTime(trip, excursion, now);
  return {
    origin,
    destination,
    ...(departureTime ? { departureTime } : {}),
  };
}
