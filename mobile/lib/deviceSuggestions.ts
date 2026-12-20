import type { SupabaseClient } from '@supabase/supabase-js';
import { searchPlacesForTheme } from './places';
import type { Excursion, Suggestion, SuggestionTheme, Trip } from './types';

const DURATIONS: Record<SuggestionTheme, number> = {
  musee: 120,
  gastronomie: 90,
  visite: 90,
  bateau: 60,
  parc: 90,
  shopping: 90,
  famille: 150,
  sport: 90,
};

export function deviceThemeFromMessage(message: string): SuggestionTheme {
  const text = message.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  if (/restaur|manger|dejeuner|diner|brunch|gastronom|caf[e]/.test(text)) return 'gastronomie';
  if (/musee|exposition|culture/.test(text)) return 'musee';
  if (/bateau|croisiere|vaporetto/.test(text)) return 'bateau';
  if (/shopping|magasin|centre commercial|marche/.test(text)) return 'shopping';
  if (/enfant|famille|familial|aquarium|parc de loisirs/.test(text)) return 'famille';
  if (/sport|velo|randonnee/.test(text)) return 'sport';
  if (/parc|jardin|nature/.test(text)) return 'parc';
  return 'visite';
}

export async function searchAndSaveDeviceSuggestions(
  supabase: SupabaseClient,
  trip: Trip,
  theme: SuggestionTheme,
  limit = 6,
  excursion: Excursion | null = null,
): Promise<{ suggestions: Suggestion[]; message: string }> {
  const locality = excursion
    ? [excursion.neighborhood, excursion.destination].filter(Boolean).join(', ')
    : [
      trip.excursion_neighborhood ?? trip.neighborhood,
      trip.excursion_destination ?? trip.destination,
    ].filter(Boolean).join(', ');
  const places = await searchPlacesForTheme(locality, theme, limit);
  if (places.length === 0) {
    return { suggestions: [], message: `Aucun lieu trouvé depuis votre appareil près de ${locality}.` };
  }
  const { data, error } = await supabase.from('suggestions').upsert(
    places.map((place) => ({
      trip_id: trip.id,
      excursion_id: excursion?.id ?? null,
      place_id: place.id,
      dedupe_key: place.id,
      theme,
      title: place.name,
      description: `${place.kind} identifié à ${locality} via ${place.source}.`,
      reason: `Proche de ${locality}. Vérifiez les horaires et la disponibilité avant votre déplacement.`,
      address: place.address,
      lat: place.lat,
      lng: place.lng,
      duration_min: DURATIONS[theme],
      price_estimate: null,
      price_level: null,
      opening_hours: place.openingHours,
      rating: null,
      rating_count: null,
      image_url: place.photoUrl,
      source_name: place.source,
      source_url: place.sourceUrl,
      external_url: null,
      ai_documented: false,
      updated_at: new Date().toISOString(),
    })),
    { onConflict: 'trip_id,dedupe_key' },
  ).select('*');
  if (error) throw new Error(error.message);
  const suggestions = (data ?? []) as Suggestion[];
  return {
    suggestions,
    message: `${suggestions.length} suggestion(s) trouvée(s) depuis votre appareil pour ${locality}.`,
  };
}

export async function respondWithDeviceSuggestions(
  supabase: SupabaseClient,
  trip: Trip,
  message: string,
  excursion: Excursion | null = null,
): Promise<{ suggestions: Suggestion[]; reply: string }> {
  const theme = deviceThemeFromMessage(message);
  const result = await searchAndSaveDeviceSuggestions(supabase, trip, theme, 6, excursion);
  const { data: existing, error: existingError } = await supabase.from('chat_messages')
    .select('id').eq('trip_id', trip.id).eq('role', 'user').eq('content', message).limit(1);
  if (existingError) throw new Error(existingError.message);
  if (!existing?.length) {
    const { error } = await supabase.from('chat_messages').insert({
      trip_id: trip.id,
      role: 'user',
      content: message,
    });
    if (error) throw new Error(error.message);
  }
  const names = result.suggestions.slice(0, 3).map((suggestion) => suggestion.title).join(', ');
  const reply = result.suggestions.length
    ? `${result.message}${names ? ` Dont ${names}.` : ''} Tu peux les consulter ou les ajouter au planning.`
    : result.message;
  const actions = [
    ...result.suggestions.map((suggestion) => ({
      type: 'suggestion',
      suggestion_id: suggestion.id,
      label: 'Voir la suggestion',
    })),
    { type: 'open_suggestions', label: 'Ouvrir le portail', theme },
  ];
  const { error } = await supabase.from('chat_messages').insert({
    trip_id: trip.id,
    role: 'assistant',
    content: reply,
    actions,
    planning_change: null,
  });
  if (error) throw new Error(error.message);
  return { suggestions: result.suggestions, reply };
}
