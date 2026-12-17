import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { supabase } from '../lib/supabase';
import { useAuth } from '../lib/auth';
import type { Trip } from '../lib/types';

type Tab = 'venir' | 'passes' | 'archives';

const TABS: { key: Tab; label: string }[] = [
  { key: 'venir', label: 'À venir' },
  { key: 'passes', label: 'Passés' },
  { key: 'archives', label: 'Archivés' },
];

export default function HomeScreen() {
  const router = useRouter();
  const { signOut } = useAuth();
  const [tab, setTab] = useState<Tab>('venir');
  const [trips, setTrips] = useState<Trip[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    const { data, error } = await supabase
      .from('trips')
      .select('*')
      .is('deleted_at', null)
      .order('created_at', { ascending: false });
    if (!error && data) setTrips(data as Trip[]);
    setLoading(false);
    setRefreshing(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const filtered = trips.filter((t) => {
    if (tab === 'archives') return t.archived_at !== null || t.status === 'archive';
    if (tab === 'passes') return t.status === 'passe';
    return ['brouillon', 'planifie', 'en_cours'].includes(t.status) && t.archived_at === null;
  });

  return (
    <View style={{ flex: 1, backgroundColor: '#fff' }}>
      <View style={{ flexDirection: 'row', paddingHorizontal: 16, paddingTop: 12, gap: 8 }}>
        {TABS.map((t) => (
          <Pressable
            key={t.key}
            onPress={() => setTab(t.key)}
            style={{
              paddingVertical: 8,
              paddingHorizontal: 14,
              borderRadius: 16,
              backgroundColor: tab === t.key ? '#111' : '#f0f1f3',
            }}
          >
            <Text style={{ color: tab === t.key ? '#fff' : '#555', fontSize: 13 }}>{t.label}</Text>
          </Pressable>
        ))}
        <View style={{ flex: 1 }} />
        <Pressable onPress={signOut} style={{ justifyContent: 'center' }}>
          <Text style={{ color: '#999', fontSize: 13 }}>Déconnexion</Text>
        </Pressable>
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: 40 }} />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => item.id}
          contentContainerStyle={{ padding: 16, gap: 12, flexGrow: 1 }}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); load(); }} />
          }
          ListEmptyComponent={
            <Text style={{ textAlign: 'center', color: '#999', marginTop: 40 }}>
              Aucun voyage ici pour le moment.
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => router.push(`/trip/${item.id}`)}
              style={{ backgroundColor: '#f6f7f9', borderRadius: 12, padding: 16, gap: 4 }}
            >
              <Text style={{ fontSize: 16, fontWeight: '600' }}>{item.destination}</Text>
              {item.flight_number ? (
                <Text style={{ color: '#555', fontSize: 13 }}>
                  {item.airline ?? ''} {item.flight_number}
                </Text>
              ) : null}
              {item.departure_datetime ? (
                <Text style={{ color: '#555', fontSize: 13 }}>
                  Départ : {new Date(item.departure_datetime).toLocaleDateString('fr-FR')}
                </Text>
              ) : null}
              {item.neighborhood ? (
                <Text style={{ color: '#555', fontSize: 13 }}>Quartier : {item.neighborhood}</Text>
              ) : null}
            </Pressable>
          )}
        />
      )}

      <Pressable
        onPress={() => router.push('/new-trip')}
        style={{
          position: 'absolute',
          right: 24,
          bottom: 24,
          width: 60,
          height: 60,
          borderRadius: 30,
          backgroundColor: '#111',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text style={{ color: '#fff', fontSize: 26 }}>+</Text>
      </Pressable>
    </View>
  );
}
