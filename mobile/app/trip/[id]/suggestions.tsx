import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import SuggestionCard from '../../../components/SuggestionCard';
import ExcursionPicker from '../../../components/ExcursionPicker';
import ExcursionRoutes from '../../../components/ExcursionRoutes';
import { searchAndSaveDeviceSuggestions } from '../../../lib/deviceSuggestions';
import { functionErrorMessage } from '../../../lib/functionError';
import { THEMES, tripDays } from '../../../lib/planner';
import { supabase } from '../../../lib/supabase';
import type { Excursion, Suggestion, SuggestionTheme, Trip } from '../../../lib/types';

type StatusFilter = 'decouvertes' | 'enregistrees' | 'ajoutees' | 'masquees';
type ThemeFilter = SuggestionTheme | 'tous';

interface ProviderDiagnostic {
  provider: 'google' | 'nominatim' | 'photon' | 'device';
  status: 'ok' | 'empty' | 'not_configured' | 'error';
  count: number;
  message: string | null;
}

const STATUS_FILTERS: { key: StatusFilter; label: string; statuses: string[] }[] = [
  { key: 'decouvertes', label: 'Découvertes', statuses: ['proposee'] },
  { key: 'enregistrees', label: 'Enregistrées', statuses: ['enregistree'] },
  { key: 'ajoutees', label: 'Ajoutées', statuses: ['ajoutee'] },
  { key: 'masquees', label: 'Masquées', statuses: ['ignoree'] },
];

export default function SuggestionsScreen() {
  const { id, theme: initialTheme } = useLocalSearchParams<{ id: string; theme?: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('decouvertes');
  const [themeFilter, setThemeFilter] = useState<ThemeFilter>(
    THEMES.some((theme) => theme.key === initialTheme) ? initialTheme as SuggestionTheme : 'tous'
  );
  const [loading, setLoading] = useState(true);
  const [searching, setSearching] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [diagnostics, setDiagnostics] = useState<ProviderDiagnostic[]>([]);
  const [excursions, setExcursions] = useState<Excursion[]>([]);
  const [selectedExcursionId, setSelectedExcursionId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: tripData, error: tripError } = await supabase
      .from('trips')
      .select('*')
      .eq('id', id)
      .single();
    if (tripError) {
      setError(tripError.message);
      setLoading(false);
      return;
    }
    if (tripData) {
      setTrip(tripData as Trip);
      setDays(tripDays(tripData as Trip));
      const { data: excursionData } = await supabase
        .from('excursions')
        .select('*')
        .eq('trip_id', id)
        .order('created_at');
      if (excursionData) {
        const rows = excursionData as Excursion[];
        setExcursions(rows);
        setSelectedExcursionId((current) =>
          current && rows.some((excursion) => excursion.id === current)
            ? current
            : rows[0]?.id ?? null
        );
      }
    }
    const { data, error: suggestionsError } = await supabase
      .from('suggestions')
      .select('*')
      .eq('trip_id', id)
      .order('created_at', { ascending: false });
    if (suggestionsError) setError(suggestionsError.message);
    else {
      setSuggestions((data ?? []) as Suggestion[]);
      setError(null);
    }
    setLoading(false);
  }, [id]);

  useFocusEffect(useCallback(() => {
    load();
  }, [load]));

  const createExcursion = async (input: { title: string; destination: string; neighborhood: string | null }) => {
    const { data, error } = await supabase.from('excursions').insert({
      trip_id: id,
      title: input.title,
      destination: input.destination,
      neighborhood: input.neighborhood,
    }).select('*').single();
    if (error) {
      setError(error.message);
      return false;
    }
    if (data) {
      const created = data as Excursion;
      setExcursions((current) => [...current, created]);
      setSelectedExcursionId(created.id);
    }
    return true;
  };

  const selectedExcursion = excursions.find((excursion) => excursion.id === selectedExcursionId) ?? null;
  const searchLocality = selectedExcursion
    ? [selectedExcursion.neighborhood, selectedExcursion.destination].filter(Boolean).join(', ')
    : [
      trip?.excursion_neighborhood ?? trip?.neighborhood,
      trip?.excursion_destination ?? trip?.destination,
    ].filter(Boolean).join(', ');

  const search = async () => {
    setSearching(true);
    setError(null);
    setMessage(null);
    setDiagnostics([]);
    const theme = themeFilter === 'tous' ? 'visite' : themeFilter;
    try {
      let serverData: { suggestions?: Suggestion[]; diagnostics?: ProviderDiagnostic[]; message?: string } | null = null;
      let serverFailed = false;
      try {
        const { data, error } = await supabase.functions.invoke('suggestions', {
          body: { trip_id: id, theme, excursion_id: selectedExcursion?.id ?? null },
        });
        serverData = data;
        serverFailed = Boolean(error);
      } catch {
        serverFailed = true;
      }
      if (!serverFailed && serverData?.suggestions?.length) {
        setDiagnostics(Array.isArray(serverData.diagnostics) ? serverData.diagnostics : []);
        setMessage(serverData.message ?? 'Recherche terminée.');
        setStatusFilter('decouvertes');
        await load();
        return;
      }
      if (!trip) throw new Error('Voyage introuvable pour lancer la recherche depuis votre appareil.');
      const result = await searchAndSaveDeviceSuggestions(supabase, trip, theme, 6, selectedExcursion);
      setDiagnostics([
        ...(serverData?.diagnostics ?? []),
        {
          provider: 'device',
          status: result.suggestions.length ? 'ok' : 'error',
          count: result.suggestions.length,
          message: result.message,
        },
      ]);
      setMessage(result.message);
      setStatusFilter('decouvertes');
      await load();
    } catch (cause) {
      setError(await functionErrorMessage(cause));
    } finally {
      setSearching(false);
    }
  };

  const updateSuggestion = (updated: Suggestion) => {
    setSuggestions((current) => current.map((item) => item.id === updated.id ? updated : item));
  };

  const activeStatuses = STATUS_FILTERS.find((filter) => filter.key === statusFilter)?.statuses ?? [];
  const filtered = suggestions.filter((suggestion) =>
    activeStatuses.includes(suggestion.status) &&
    (themeFilter === 'tous' || suggestion.theme === themeFilter)
  );

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 14, backgroundColor: '#f8f9fb', flexGrow: 1 }}>
      <View style={{ gap: 5 }}>
        <Text style={{ fontSize: 23, fontWeight: '800', color: '#111' }}>Suggestions — {trip?.destination ?? 'Voyage'}</Text>
        <Text style={{ color: '#68707a', lineHeight: 19 }}>
          Des lieux nommés et documentés près de {searchLocality || 'votre destination'}, à enregistrer ou à ajouter à votre programme.
        </Text>
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/trip/${id}/chat`)}
        style={{ backgroundColor: '#eaf1ff', borderRadius: 10, padding: 12 }}
      >
        <Text style={{ color: '#2f5fd0', fontWeight: '600', textAlign: 'center' }}>💬 Demander une idée à l’assistant</Text>
      </Pressable>

      <ExcursionPicker
        excursions={excursions}
        selectedId={selectedExcursionId}
        onSelect={setSelectedExcursionId}
        onCreate={createExcursion}
      />

      {trip ? <ExcursionRoutes trip={trip} excursions={excursions} /> : null}

      <View style={{ backgroundColor: '#fff', borderRadius: 12, padding: 13, gap: 10, borderWidth: 1, borderColor: '#e5e7eb' }}>
        <Text style={{ fontWeight: '700' }}>Rechercher par thème</Text>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 7 }}>
          <Pressable
            accessibilityRole="button"
            onPress={() => setThemeFilter('tous')}
            style={{ ...filterChip, backgroundColor: themeFilter === 'tous' ? '#111' : '#f0f1f3' }}
          >
            <Text style={{ ...filterText, color: themeFilter === 'tous' ? '#fff' : '#222' }}>Tous</Text>
          </Pressable>
          {THEMES.map((theme) => {
            const selected = themeFilter === theme.key;
            return (
              <Pressable
                accessibilityRole="button"
                key={theme.key}
                onPress={() => setThemeFilter(theme.key)}
                style={{ ...filterChip, backgroundColor: selected ? '#111' : '#f0f1f3' }}
              >
                <Text style={{ ...filterText, color: selected ? '#fff' : '#222' }}>{theme.emoji} {theme.label}</Text>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={searching}
          onPress={search}
          style={{ backgroundColor: '#2f5fd0', borderRadius: 10, padding: 13, opacity: searching ? 0.6 : 1 }}
        >
          {searching ? <ActivityIndicator color="#fff" /> : (
            <Text style={{ color: '#fff', fontWeight: '700', textAlign: 'center' }}>
              ⌕ Rechercher avec Google Places + OpenStreetMap
            </Text>
          )}
        </Pressable>
        <Text style={{ color: '#777', fontSize: 11, lineHeight: 16 }}>
          Recherche dans un rayon de 5 km. Google Places est utilisé si sa clé serveur est configurée, avec OpenStreetMap en complément. La description IA est ajoutée si Mistral est configuré.
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 7 }}>
        {STATUS_FILTERS.map((filter) => {
          const selected = statusFilter === filter.key;
          const count = suggestions.filter((suggestion) => filter.statuses.includes(suggestion.status)).length;
          return (
            <Pressable
              accessibilityRole="button"
              key={filter.key}
              onPress={() => setStatusFilter(filter.key)}
              style={{ paddingHorizontal: 12, paddingVertical: 9, borderRadius: 18, backgroundColor: selected ? '#111' : '#e9ebef' }}
            >
              <Text style={{ color: selected ? '#fff' : '#333', fontSize: 12, fontWeight: '600' }}>
                {filter.label} {count}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {message ? <Text style={{ color: '#1c7c3d' }}>{message}</Text> : null}
      {error ? (
        <>
          <Text
            selectable
            accessibilityHint="Appui long pour copier le message d’erreur"
            style={{ color: '#c0392b' }}
          >
            {error}
          </Text>
          <Text style={{ color: '#777', fontSize: 11 }}>
            Maintiens le message d’erreur pour le copier.
          </Text>
        </>
      ) : null}
      {diagnostics.map((diagnostic) => (
        <Text
          key={diagnostic.provider}
          selectable
          accessibilityHint="Appui long pour copier ce diagnostic"
          style={{ color: diagnostic.status === 'error' ? '#c0392b' : diagnostic.status === 'ok' ? '#1c7c3d' : '#8a6d1a', fontSize: 12 }}
        >
          {diagnostic.provider === 'device' ? 'Recherche depuis votre appareil' : diagnostic.provider === 'google' ? 'Google Places' : diagnostic.provider === 'nominatim' ? 'OpenStreetMap/Nominatim' : 'OpenStreetMap/Photon'} : {diagnostic.status === 'ok' ? `${diagnostic.count} résultat(s)` : diagnostic.message ?? diagnostic.status}
        </Text>
      ))}
      {loading ? <ActivityIndicator style={{ marginTop: 24 }} /> : null}

      {!loading && filtered.length === 0 ? (
        <View style={{ alignItems: 'center', padding: 28, gap: 8 }}>
          <Text style={{ fontSize: 32 }}>🧭</Text>
          <Text style={{ fontWeight: '700', textAlign: 'center' }}>Aucune suggestion dans cette vue</Text>
          <Text style={{ color: '#777', textAlign: 'center', lineHeight: 19 }}>
            Lance une recherche par thème ou demande directement une idée à l’assistant.
          </Text>
        </View>
      ) : null}

      {filtered.map((suggestion) => (
        <SuggestionCard
          key={suggestion.id}
          suggestion={suggestion}
          days={days}
          onChange={updateSuggestion}
        />
      ))}
    </ScrollView>
  );
}

const filterChip = {
  borderRadius: 16,
  paddingHorizontal: 10,
  paddingVertical: 7,
} as const;

const filterText = { fontSize: 12, fontWeight: '600' } as const;
