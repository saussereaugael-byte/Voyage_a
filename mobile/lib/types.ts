export type TripStatus =
  | 'brouillon'
  | 'planifie'
  | 'en_cours'
  | 'passe'
  | 'avorte'
  | 'archive';

export interface Trip {
  id: string;
  destination: string;
  airport_code: string | null;
  airline: string | null;
  flight_number: string | null;
  departure_datetime: string | null;
  arrival_datetime: string | null;
  return_departure_datetime: string | null;
  return_arrival_datetime: string | null;
  schedule_estimated: boolean;
  neighborhood: string | null;
  status: TripStatus;
  archived_at: string | null;
  created_at: string;
}

export type TravelerKind = 'adult' | 'child';

export interface Traveler {
  id: string;
  trip_id: string;
  kind: TravelerKind;
  age: number | null;
  walks: boolean | null;
}
