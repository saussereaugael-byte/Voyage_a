import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Image, Linking, Pressable, ScrollView, Text, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../../../lib/supabase';
import { nearbyMuseums, nearbyRestaurants, type Place } from '../../../../lib/places';
import type { Trip } from '../../../../lib/types';
import {
  formatTransportDuration,
  formatTransportFare,
  localizeTransportMode,
} from '../../../../lib/destination';
import { getResidencePoint } from '../../../../lib/routes';

interface ActivityDetails {
  id: string;
  title: string;
  description: string | null;
  image_url: string | null;
  tips: string | null;
}

interface PlanningItem {
  id: string;
  trip_id: string;
  activity_id: string | null;
  activities: ActivityDetails | null;
  day_index: number;
  start_time: string | null;
  duration_min: number | null;
  title: string;
  transport_mode: string | null;
  transport_price: number | null;
  transport_duration_min: number | null;
  next_suggestion: string | null;
  notes: string | null;
}

export default function ActivityScreen() {
  const { id, itemId } = useLocalSearchParams<{ id: string; itemId: string }>();
  const router = useRouter();
  const [item, setItem] = useState<PlanningItem | null>(null);
  const [trip, setTrip] = useState<Trip | null>(null);
  const [next, setNext] = useState<PlanningItem | null>(null);
  const [restaurants, setRestaurants] = useState<Place[]>([]);
  const [museums, setMuseums] = useState<Place[]>([]);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data: it } = await supabase.from('planning_items').select('*, activities(*)').eq('id', itemId).single();
    if (it) setItem(it as PlanningItem);
    const { data: t } = await supabase.from('trips').select('*').eq('id', id).single();
    if (t) setTrip(t as Trip);
    const { data: nxt } = await supabase
      .from('planning_items')
      .select('*')
      .eq('trip_id', id)
      .eq('day_index', (it as PlanningItem)?.day_index ?? 0)
      .gt('start_time', (it as PlanningItem)?.start_time ?? '')
      .order('start_time')
      .limit(1)
      .maybeSingle();
    if (nxt) setNext(nxt as PlanningItem);
    if (t) {
      const locality = [
        t.excursion_neighborhood ?? t.neighborhood,
        t.excursion_destination ?? t.destination,
      ].filter(Boolean).join(', ');
      const [r, m] = await Promise.all([nearbyRestaurants(locality), nearbyMuseums(locality)]);
      setRestaurants(r);
      setMuseums(m);
    }
    setLoading(false);
  }, [id, itemId]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading || !item) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <ScrollView contentContainerStyle={{ backgroundColor: '#fff' }}>
      {item.activities?.image_url ? (
        <Image source={{ uri: item.activities.image_url }} style={{ width: '100%', height: 180 }} resizeMode="cover" />
      ) : (
        <View style={{ height: 180, backgroundColor: '#cfd8e3', alignItems: 'center', justifyContent: 'center' }}>
          <Text style={{ fontSize: 56 }}>🎯</Text>
          <Text style={{ color: '#445', fontSize: 12 }}>Activité du planning</Text>
        </View>
      )}
      <View style={{ padding: 16, gap: 14 }}>
        <View>
          <Text style={{ fontSize: 20, fontWeight: '700' }}>{item.title}</Text>
          <Text style={{ color: '#777' }}>{trip?.destination} · Jour {item.day_index + 1}</Text>
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <View style={chip}><Text>⏱️ {item.duration_min ?? '?'} min</Text></View>
          <View style={chip}><Text>🕘 {item.start_time ?? '--:--'}</Text></View>
        </View>

        <Section title="💡 Présentation et préconisations">
          {item.activities?.description ? <Text style={{ lineHeight: 20 }}>{item.activities.description}</Text> : null}
          {item.activities?.tips ? <Text style={{ color: '#40506a', lineHeight: 20 }}>{item.activities.tips}</Text> : null}
          {item.notes ? <Text style={{ color: '#8a6d1a' }}>{item.notes}</Text> : null}
          {!item.activities?.description && !item.activities?.tips ? (
            <Text>Idée de planning à préciser avec un lieu nommé ; vérifie l'ouverture à l'horaire prévu.</Text>
          ) : null}
        </Section>

        <Section title="➡️ Ensuite">
          <Text>{next ? `${next.start_time ?? ''} — ${next.title}` : 'Rien de prévu ensuite ce jour-là.'}</Text>
        </Section>

        <Section title="🍽️ Manger à proximité">
          {restaurants.length === 0 ? (
            <Text style={{ color: '#999' }}>Restaurants non trouvés pour le moment.</Text>
          ) : (
            restaurants.map((restaurant) => <PlaceRow key={restaurant.id} place={restaurant} />)
          )}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/trip/${id}/suggestions?theme=gastronomie`)}
            style={{ alignSelf: 'flex-start', backgroundColor: '#eaf1ff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 4 }}
          >
            <Text style={{ color: '#2f5fd0', fontSize: 12, fontWeight: '600' }}>⌕ Rechercher et enregistrer un restaurant</Text>
          </Pressable>
        </Section>

        <Section title="🚇 Comment s'y rendre">
          <Text>
            {localizeTransportMode(item.transport_mode, trip?.destination, item.title)}
            {' depuis '}{trip ? getResidencePoint(trip) || trip.destination : '—'}
          </Text>
          <Text style={{ color: '#666', fontSize: 12 }}>
            {formatTransportDuration(item.transport_duration_min)}
            {' · '}{formatTransportFare(item.transport_price, trip?.destination)}
          </Text>
        </Section>

        <Section title="🏛️ À voir aussi à proximité">
          {museums.length === 0 ? <Text style={{ color: '#999' }}>Aucun musée trouvé pour le moment.</Text> : null}
          {museums.map((museum) => <PlaceRow key={museum.id} place={museum} />)}
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push(`/trip/${id}/suggestions?theme=musee`)}
            style={{ alignSelf: 'flex-start', backgroundColor: '#eaf1ff', borderRadius: 8, paddingHorizontal: 10, paddingVertical: 8, marginTop: 4 }}
          >
            <Text style={{ color: '#2f5fd0', fontSize: 12, fontWeight: '600' }}>⌕ Voir des suggestions documentées</Text>
          </Pressable>
        </Section>
      </View>
    </ScrollView>
  );
}

const chip = {
  backgroundColor: '#f6f7f9',
  borderRadius: 16,
  paddingVertical: 8,
  paddingHorizontal: 12,
} as const;

function PlaceRow({ place }: { place: Place }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 }}>
      {place.photoUrl ? (
        <Image source={{ uri: place.photoUrl }} style={{ width: 44, height: 44, borderRadius: 8 }} />
      ) : null}
      <View style={{ flex: 1, gap: 3 }}>
        <Text style={{ fontWeight: '600' }}>{place.name}</Text>
        {place.address ? <Text style={{ color: '#666', fontSize: 12 }} numberOfLines={2}>{place.address}</Text> : null}
        {place.openingHours ? <Text style={{ color: '#666', fontSize: 12 }} numberOfLines={2}>🕘 {place.openingHours}</Text> : null}
        <Pressable
          accessibilityRole="link"
          disabled={!place.sourceUrl}
          onPress={() => {
            if (place.sourceUrl) Linking.openURL(place.sourceUrl).catch(() => undefined);
          }}
        >
          <Text style={{ color: '#2f5fd0', fontSize: 11 }}>📚 {place.source}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 14, fontWeight: '700' }}>{title}</Text>
      {children}
    </View>
  );
}
