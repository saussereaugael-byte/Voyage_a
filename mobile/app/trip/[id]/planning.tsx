import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Pressable } from 'react-native';
import { supabase } from '../../../lib/supabase';
import type { Trip } from '../../../lib/types';
import { THEMES, type Theme } from '../../../lib/planner';
import {
  formatTransportDuration,
  formatTransportFare,
  localizeTransportMode,
} from '../../../lib/destination';

interface PlanningItem {
  id: string;
  day_index: number;
  theme: Theme | null;
  start_time: string | null;
  duration_min: number | null;
  title: string;
  transport_mode: string | null;
  transport_price: number | null;
  transport_duration_min: number | null;
  notes: string | null;
}

export default function PlanningScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [items, setItems] = useState<PlanningItem[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data: t } = await supabase.from('trips').select('*').eq('id', id).single();
    if (t) setTrip(t as Trip);
    const { data } = await supabase
      .from('planning_items')
      .select('*')
      .eq('trip_id', id)
      .order('day_index')
      .order('start_time');
    if (data) setItems(data as PlanningItem[]);
    setLoading(false);
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  const days = [...new Set(items.map((i) => i.day_index))];

  return (
    <FlatList
      data={days}
      keyExtractor={(d) => String(d)}
      contentContainerStyle={{ padding: 16, gap: 12, backgroundColor: '#fff' }}
      ListHeaderComponent={
        <View style={{ gap: 10 }}>
          <Text style={{ fontSize: 18, fontWeight: '700' }}>Planning — {trip?.destination}</Text>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/trip/${id}/suggestions`)}
              style={{ flex: 1, backgroundColor: '#6c4cc4', borderRadius: 9, padding: 11 }}
            >
              <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600', fontSize: 12 }}>🧭 Trouver des lieux nommés</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push(`/trip/${id}/chat`)}
              style={{ flex: 1, backgroundColor: '#1c7c3d', borderRadius: 9, padding: 11 }}
            >
              <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600', fontSize: 12 }}>💬 Demander à l’assistant</Text>
            </Pressable>
          </View>
        </View>
      }
      ListEmptyComponent={
        <Text style={{ color: '#999', textAlign: 'center', marginTop: 24 }}>
          Aucun planning. Choisis tes thèmes depuis la fiche du voyage.
        </Text>
      }
      renderItem={({ item: dayIndex }) => (
        <View style={{ backgroundColor: '#f6f7f9', borderRadius: 12, padding: 14, gap: 8 }}>
          <Text style={{ fontWeight: '700' }}>Jour {dayIndex + 1}</Text>
          {items
            .filter((i) => i.day_index === dayIndex)
            .map((i) => (
              <Pressable
                key={i.id}
                onPress={() => router.push(`/trip/${id}/activity/${i.id}`)}
                style={{ borderLeftWidth: 3, borderLeftColor: '#2f5fd0', paddingLeft: 10, gap: 2 }}
              >
                <Text style={{ fontSize: 12, color: '#888' }}>
                  {i.start_time ?? '--:--'} · {i.duration_min ?? '?'} min
                </Text>
                <Text style={{ fontWeight: '600' }}>
                  {i.theme ? `${THEMES.find((t) => t.key === i.theme)?.emoji ?? ''} ` : ''}{i.title}
                </Text>
                <Text style={{ fontSize: 12, color: '#555' }}>
                  {localizeTransportMode(i.transport_mode, trip?.destination, i.title)}
                  {' · '}{formatTransportDuration(i.transport_duration_min)}
                  {' · '}{formatTransportFare(i.transport_price, trip?.destination)}
                </Text>
                {i.notes ? <Text style={{ fontSize: 12, color: '#8a6d1a' }}>{i.notes}</Text> : null}
              </Pressable>
            ))}
        </View>
      )}
    />
  );
}
