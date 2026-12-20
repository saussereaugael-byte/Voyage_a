import type { Trip, Traveler } from './types';
import type { DayForecast } from './weather';
import { getTransportDetails, type TransportKind } from './destination';

export type Theme =
  | 'musee'
  | 'gastronomie'
  | 'visite'
  | 'bateau'
  | 'parc'
  | 'shopping'
  | 'famille'
  | 'sport';

export const THEMES: { key: Theme; label: string; emoji: string }[] = [
  { key: 'musee', label: 'Musées', emoji: '🏛️' },
  { key: 'gastronomie', label: 'Gastronomie', emoji: '🍜' },
  { key: 'visite', label: 'Visites', emoji: '🗼' },
  { key: 'bateau', label: 'Bateau', emoji: '⛴️' },
  { key: 'parc', label: 'Parcs & nature', emoji: '🌳' },
  { key: 'shopping', label: 'Shopping', emoji: '🛍️' },
  { key: 'famille', label: 'Famille', emoji: '👨‍👩‍👧' },
  { key: 'sport', label: 'Sport', emoji: '🚴' },
];

interface ActivityTemplate {
  title: string;
  durationMin: number;
  indoor: boolean;
  transportKind: TransportKind;
}

const TEMPLATES: Record<Theme, ActivityTemplate[]> = {
  musee: [
    { title: 'Visite de musée', durationMin: 150, indoor: true, transportKind: 'public' },
    { title: 'Exposition temporaire', durationMin: 90, indoor: true, transportKind: 'public' },
  ],
  gastronomie: [
    { title: 'Dîner gastronomique', durationMin: 120, indoor: true, transportKind: 'public' },
    { title: 'Tour gastronomique de quartier', durationMin: 180, indoor: false, transportKind: 'walking' },
  ],
  visite: [
    { title: 'Visite guidée du centre historique', durationMin: 150, indoor: false, transportKind: 'walking' },
    { title: 'Monument emblématique', durationMin: 90, indoor: false, transportKind: 'public' },
  ],
  bateau: [
    { title: 'Croisière', durationMin: 120, indoor: false, transportKind: 'boat' },
    { title: 'Traversée en vaporetto', durationMin: 45, indoor: false, transportKind: 'boat' },
  ],
  parc: [
    { title: 'Parc et jardins', durationMin: 120, indoor: false, transportKind: 'public' },
    { title: 'Pique-nique au parc', durationMin: 90, indoor: false, transportKind: 'walking' },
  ],
  shopping: [
    { title: 'Quartier commerçant', durationMin: 120, indoor: true, transportKind: 'public' },
    { title: 'Marché local', durationMin: 90, indoor: false, transportKind: 'public' },
  ],
  famille: [
    { title: 'Activité familiale (parc à thème / aquarium)', durationMin: 180, indoor: true, transportKind: 'public' },
    { title: 'Aire de jeux du quartier', durationMin: 60, indoor: false, transportKind: 'walking' },
  ],
  sport: [
    { title: 'Location de vélos / balade', durationMin: 120, indoor: false, transportKind: 'walking' },
    { title: 'Activité sportive encadrée', durationMin: 90, indoor: true, transportKind: 'public' },
  ],
};

export interface PlanningDraft {
  day_index: number;
  theme: Theme;
  start_time: string;
  duration_min: number;
  title: string;
  transport_mode: string;
  transport_price: number | null;
  transport_duration_min: number | null;
  notes: string;
}

export function toLocalDateStr(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function tripDays(trip: Trip): string[] {
  if (!trip.departure_datetime) return [];
  const start = new Date(trip.departure_datetime);
  const end = trip.return_departure_datetime ? new Date(trip.return_departure_datetime) : start;
  const days: string[] = [];
  const cur = new Date(start);
  cur.setHours(0, 0, 0, 0);
  const last = new Date(end);
  last.setHours(0, 0, 0, 0);
  while (cur <= last) {
    days.push(toLocalDateStr(cur));
    cur.setDate(cur.getDate() + 1);
  }
  return days;
}

export function generatePlanning(
  trip: Trip,
  travelers: Traveler[],
  dayThemes: Record<number, Theme[]>,
  forecast: DayForecast[] | null
): PlanningDraft[] {
  const days = tripDays(trip);
  const hasKids = travelers.some((t) => t.kind === 'child');
  const items: PlanningDraft[] = [];
  const slots = ['09:00', '14:00', '19:00'];

  days.forEach((day, dayIndex) => {
    const meteo = forecast?.find((f) => f.date === day);
    const rainy = (meteo?.precipProb ?? 0) >= 50; // RN-05
    const dayThemesList = dayThemes[dayIndex]?.length
      ? [...dayThemes[dayIndex]]
      : hasKids
        ? ['famille' as Theme]
        : ['visite' as Theme];

    slots.forEach((slot, slotIndex) => {
      const theme = dayThemesList[slotIndex % dayThemesList.length];
      const pool = TEMPLATES[theme].filter((t) => (rainy ? t.indoor : true));
      const tpl = (pool.length ? pool : TEMPLATES[theme])[(dayIndex + slotIndex) % (pool.length ? pool.length : TEMPLATES[theme].length)];
      const transport = getTransportDetails(tpl.transportKind, trip.destination);
      items.push({
        day_index: dayIndex,
        theme,
        start_time: slot,
        duration_min: tpl.durationMin,
        title: `${tpl.title} — ${trip.destination}`,
        transport_mode: transport.mode,
        transport_price: transport.price,
        transport_duration_min: transport.durationMin,
        notes: rainy ? 'Jour de pluie : activité couverte (RN-05)' : '',
      });
    });
  });
  return items;
}
