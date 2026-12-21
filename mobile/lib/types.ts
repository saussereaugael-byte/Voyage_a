export interface Excursion {
  id: string;
  trip_id: string;
  title: string;
  destination: string;
  neighborhood: string | null;
  day_index: number | null;
  start_time: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
}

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
  residence_address: string | null;
  excursion_destination: string | null;
  excursion_neighborhood: string | null;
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

export type SuggestionTheme =
  | 'musee'
  | 'gastronomie'
  | 'visite'
  | 'bateau'
  | 'parc'
  | 'shopping'
  | 'famille'
  | 'sport';

export type SuggestionStatus = 'proposee' | 'enregistree' | 'ignoree' | 'ajoutee';

export interface Suggestion {
  id: string;
  trip_id: string;
  excursion_id: string | null;
  planning_item_id: string | null;
  place_id: string | null;
  dedupe_key: string;
  theme: SuggestionTheme;
  title: string;
  description: string;
  reason: string;
  address: string | null;
  lat: number | null;
  lng: number | null;
  duration_min: number | null;
  price_estimate: string | null;
  price_level: string | null;
  opening_hours: string | null;
  rating: number | null;
  rating_count: number | null;
  image_url: string | null;
  source_name: string;
  source_url: string | null;
  external_url: string | null;
  ai_documented: boolean;
  status: SuggestionStatus;
  created_at: string;
  updated_at: string;
}
