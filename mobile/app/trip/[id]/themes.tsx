import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../../lib/supabase';
import { THEMES, generatePlanning, tripDays, type Theme } from '../../../lib/planner';
import { fetchForecast } from '../../../lib/weather';
import type { Trip, Traveler } from '../../../lib/types';

function planningKey(dayIndex: number, startTime: string | null, title: string): string {
  return `${dayIndex}|${startTime?.slice(0, 5) ?? ''}|${title}`;
}

export default function ThemesScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const [selected, setSelected] = useState<Record<number, Theme[]>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    const { data: t } = await supabase.from('trips').select('*').eq('id', id).single();
    if (!t) return;
    setTrip(t as Trip);
    const d = tripDays(t as Trip);
    setDays(d);
    const { data: dt } = await supabase.from('day_themes').select('day_index, theme').eq('trip_id', id);
    if (dt) {
      const map: Record<number, Theme[]> = {};
      for (const row of dt) {
        map[row.day_index] = [...(map[row.day_index] ?? []), row.theme as Theme];
      }
      setSelected(map);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const toggle = (dayIndex: number, t: Theme) =>
    setSelected((prev) => {
      const cur = prev[dayIndex] ?? [];
      return { ...prev, [dayIndex]: cur.includes(t) ? cur.filter((x) => x !== t) : [...cur, t] };
    });

  const generate = async () => {
    if (!trip) return;
    if (Object.values(selected).every((v) => v.length === 0)) {
      return setError('Choisis au moins un thème pour une journée (RN-06).');
    }
    setError(null);
    setBusy(true);
    const { data: travelers } = await supabase.from('travelers').select('*').eq('trip_id', id);
    const { data: existing, error: existingError } = await supabase
      .from('planning_items')
      .select('day_index, start_time, title')
      .eq('trip_id', id);
    if (existingError) {
      setError(existingError.message);
      setBusy(false);
      return;
    }

    await supabase.from('day_themes').delete().eq('trip_id', id);
    const rows = Object.entries(selected).flatMap(([d, themes]) =>
      themes.map((theme) => ({ trip_id: id, day_index: Number(d), theme }))
    );
    if (rows.length > 0) await supabase.from('day_themes').insert(rows);

    const forecast = await fetchForecast(trip.destination, trip.departure_datetime, trip.return_departure_datetime);
    const existingKeys = new Set(
      (existing ?? []).map((item) => planningKey(item.day_index, item.start_time, item.title)),
    );
    const items = generatePlanning(trip, (travelers ?? []) as Traveler[], selected, forecast)
      .filter((item) => !existingKeys.has(planningKey(item.day_index, item.start_time, item.title)));
    let insErr: { message: string } | null = null;
    if (items.length > 0) {
      const { error } = await supabase
        .from('planning_items')
        .insert(items.map((i) => ({ ...i, trip_id: id })));
      insErr = error;
    }
    if (insErr) setError(insErr.message);
    setBusy(false);
    if (!insErr) {
      await supabase.from('trips').update({ status: 'planifie' }).eq('id', id);
      router.push(`/trip/${id}/planning`);
    }
  };

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, backgroundColor: '#fff' }}>
      <Text style={{ fontSize: 18, fontWeight: '700' }}>Thèmes par jour — {trip?.destination}</Text>
      <Text style={{ color: '#777', fontSize: 13 }}>
        Choisis les thèmes de chaque journée. La génération ajoute uniquement les activités absentes et conserve les ajouts manuels et les suggestions.
      </Text>

      {days.map((day, dayIndex) => (
        <View key={day} style={{ backgroundColor: '#f6f7f9', borderRadius: 12, padding: 12, gap: 8 }}>
          <Text style={{ fontWeight: '700' }}>
            Jour {dayIndex + 1} · {new Date(day).toLocaleDateString('fr-FR', { weekday: 'long', day: '2-digit', month: '2-digit' })}
          </Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {THEMES.map((t) => {
              const on = (selected[dayIndex] ?? []).includes(t.key);
              return (
                <Pressable
                  key={t.key}
                  onPress={() => toggle(dayIndex, t.key)}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 4,
                    paddingVertical: 6,
                    paddingHorizontal: 10,
                    borderRadius: 14,
                    backgroundColor: on ? '#111' : '#fff',
                    borderWidth: 1,
                    borderColor: on ? '#111' : '#ddd',
                  }}
                >
                  <Text style={{ fontSize: 13 }}>{t.emoji}</Text>
                  <Text style={{ fontSize: 12, color: on ? '#fff' : '#111' }}>{t.label}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}

      {error ? <Text style={{ color: 'red' }}>{error}</Text> : null}
      {busy ? (
        <ActivityIndicator style={{ marginVertical: 8 }} />
      ) : (
        <Pressable onPress={generate} style={{ backgroundColor: '#111', padding: 14, borderRadius: 10 }}>
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>Ajouter les activités manquantes</Text>
        </Pressable>
      )}
    </ScrollView>
  );
}
