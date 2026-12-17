import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../../lib/supabase';
import { THEMES, generatePlanning, type Theme } from '../../../lib/planner';
import { fetchForecast } from '../../../lib/weather';
import type { Trip, Traveler } from '../../../lib/types';

export default function ThemesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [selected, setSelected] = useState<Theme[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = (t: Theme) =>
    setSelected((prev) => (prev.includes(t) ? prev.filter((x) => x !== t) : [...prev, t]));

  const generate = async () => {
    if (selected.length === 0) return setError('Choisis au moins un thème (RN-06).');
    setError(null);
    setBusy(true);
    const { data: trip } = await supabase.from('trips').select('*').eq('id', id).single();
    const { data: travelers } = await supabase.from('travelers').select('*').eq('trip_id', id);
    if (!trip) return setBusy(false);

    await supabase.from('themes').delete().eq('trip_id', id);
    await supabase.from('themes').insert(selected.map((theme) => ({ trip_id: id, theme })));

    await supabase.from('planning_items').delete().eq('trip_id', id);
    const forecast = await fetchForecast(trip.destination, trip.departure_datetime, trip.return_departure_datetime);
    const items = generatePlanning(trip as Trip, (travelers ?? []) as Traveler[], selected, forecast);
    const { error: insErr } = await supabase
      .from('planning_items')
      .insert(items.map((i) => ({ ...i, trip_id: id })));
    if (insErr) setError(insErr.message);
    setBusy(false);
    if (!insErr) {
      await supabase.from('trips').update({ status: 'planifie' }).eq('id', id);
      router.push(`/trip/${id}/planning`);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 12, backgroundColor: '#fff' }}>
      <Text style={{ fontSize: 18, fontWeight: '700' }}>Tes thèmes</Text>
      <Text style={{ color: '#777', fontSize: 13 }}>Le planning s'adapte à tes centres d'intérêt</Text>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {THEMES.map((t) => {
          const on = selected.includes(t.key);
          return (
            <Pressable
              key={t.key}
              onPress={() => toggle(t.key)}
              style={{
                width: '47%',
                padding: 16,
                borderRadius: 12,
                backgroundColor: on ? '#111' : '#f6f7f9',
              }}
            >
              <Text style={{ fontSize: 24 }}>{t.emoji}</Text>
              <Text style={{ color: on ? '#fff' : '#111', fontWeight: '600', marginTop: 4 }}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>
      {error ? <Text style={{ color: 'red' }}>{error}</Text> : null}
      {busy ? (
        <ActivityIndicator style={{ marginVertical: 8 }} />
      ) : (
        <Pressable onPress={generate} style={{ backgroundColor: '#111', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>
            Générer le planning ({selected.length} thème{selected.length > 1 ? 's' : ''})
          </Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
