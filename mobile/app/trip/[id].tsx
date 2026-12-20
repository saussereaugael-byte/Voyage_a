import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Text,
  View,
} from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { supabase } from '../../lib/supabase';
import type { Trip, Traveler } from '../../lib/types';
import { fetchForecast, weatherEmoji, type DayForecast } from '../../lib/weather';

const TRAJET_AEROPORT_MIN = 45; // estimation par défaut, affinée plus tard avec les données transport
const MARGE_ENREGISTREMENT_H = 3; // vol international (RN-03)

function fmt(dt: string | null) {
  if (!dt) return '—';
  return new Date(dt).toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function minusMinutes(iso: string, min: number) {
  return new Date(new Date(iso).getTime() - min * 60000);
}

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [travelers, setTravelers] = useState<Traveler[]>([]);
  const [forecast, setForecast] = useState<DayForecast[] | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    const { data } = await supabase.from('trips').select('*').eq('id', id).single();
    if (data) setTrip(data as Trip);
    const { data: t } = await supabase.from('travelers').select('*').eq('trip_id', id);
    if (t) setTravelers(t as Traveler[]);
    setLoading(false);
    if (data) {
      const f = await fetchForecast(data.destination, data.departure_datetime, data.return_departure_datetime);
      setForecast(f);
    }
  }, [id]);

  useEffect(() => {
    load();
  }, [load]);

  const updateStatus = async (patch: Partial<Trip>) => {
    const { error } = await supabase.from('trips').update(patch).eq('id', id);
    if (error) Alert.alert('Erreur', error.message);
    else load();
  };

  const remove = () => {
    Alert.alert('Supprimer ce voyage ?', 'Action définitive (voyage avorté).', [
      { text: 'Annuler', style: 'cancel' },
      {
        text: 'Supprimer',
        style: 'destructive',
        onPress: async () => {
          const { error } = await supabase
            .from('trips')
            .update({ deleted_at: new Date().toISOString() })
            .eq('id', id);
          if (error) Alert.alert('Erreur', error.message);
          else router.back();
        },
      },
    ]);
  };

  if (loading || !trip) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  const kids = travelers.filter((t) => t.kind === 'child');
  const hasStroller = kids.some((k) => k.walks === false);
  const trajetMin = TRAJET_AEROPORT_MIN + (hasStroller ? 15 : 0); // RN-04

  const departLogement = trip.departure_datetime
    ? minusMinutes(trip.departure_datetime, MARGE_ENREGISTREMENT_H * 60 + trajetMin)
    : null;
  const departAeroportisse = trip.arrival_datetime
    ? minusMinutes(trip.arrival_datetime, -45)
    : null;

  return (
    <ScrollView contentContainerStyle={{ padding: 16, gap: 16, backgroundColor: '#fff' }}>
      <View style={card}>
        <Text style={{ fontSize: 20, fontWeight: '700' }}>{trip.destination}</Text>
        <Text style={{ color: '#555' }}>
          {trip.airline ?? ''} {trip.flight_number ?? ''} · Statut : {trip.status}
        </Text>
        <Text style={{ color: '#555' }}>✈️ Aller : {fmt(trip.departure_datetime)} → {fmt(trip.arrival_datetime)}</Text>
        <Text style={{ color: '#555' }}>🛬 Retour : {fmt(trip.return_departure_datetime)} → {fmt(trip.return_arrival_datetime)}</Text>
        {trip.schedule_estimated ? (
          <Text style={{ color: '#8a6d1a', fontSize: 12 }}>Horaires saisis manuellement (estimés)</Text>
        ) : null}
        <Text style={{ color: '#555' }}>🏨 Quartier : {trip.neighborhood ?? '—'}</Text>
        {trip.excursion_destination || trip.excursion_neighborhood ? (
          <Text style={{ color: '#555' }}>
            🧭 Excursions : {[trip.excursion_neighborhood, trip.excursion_destination].filter(Boolean).join(', ')}
          </Text>
        ) : null}
        <Text style={{ color: '#555' }}>
          👥 {travelers.filter((t) => t.kind === 'adult').length} adulte(s)
          {kids.length ? ` · ${kids.length} enfant(s) (${kids.map((k) => `${k.age} ans${k.walks === false ? ', poussette' : ''}`).join(', ')})` : ''}
        </Text>
      </View>

      {forecast ? (
        <View style={card}>
          <Text style={cardTitle}>🌤️ Météo — {trip.destination}</Text>
          {forecast.map((f) => (
            <View key={f.date} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ width: 76, color: '#555', fontSize: 13 }}>
                {new Date(f.date).toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit', month: '2-digit' })}
              </Text>
              <Text style={{ fontSize: 16 }}>{weatherEmoji(f.weatherCode)}</Text>
              <Text style={{ fontSize: 13 }}>{f.tMin}° / {f.tMax}°</Text>
              <Text style={{ fontSize: 13, color: f.precipProb >= 50 ? '#8a6d1a' : '#555' }}>
                🌧️ {f.precipProb}%
              </Text>
            </View>
          ))}
          {forecast.some((f) => f.precipProb >= 50) ? (
            <Text style={{ color: '#8a6d1a', fontSize: 12 }}>☔ Pluie prévue : activités couvertes privilégiées ces jours-là (RN-05)</Text>
          ) : null}
        </View>
      ) : null}

      <View style={card}>
        <Text style={cardTitle}>🛬 Arrivée</Text>
        <Text>Atterrissage : {fmt(trip.arrival_datetime)}</Text>
        <Text>Départ de l'aéroport conseillé : {departAeroportisse ? fmt(departAeroportisse.toISOString()) : '—'}</Text>
        <Text>Mode : transport local vers {trip.neighborhood ?? trip.destination} (métro/bus/taxi selon la ville)</Text>
        <Text>Durée estimée : ~{trajetMin} min</Text>
        {hasStroller ? <Text style={{ color: '#8a6d1a' }}>👶 Poussette : prévoir +15 min et modes compatibles</Text> : null}
      </View>

      <View style={card}>
        <Text style={cardTitle}>🛫 Départ</Text>
        <Text>Décollage : {fmt(trip.departure_datetime)}</Text>
        <Text>Départ du logement conseillé : {departLogement ? fmt(departLogement.toISOString()) : '—'} (marge {MARGE_ENREGISTREMENT_H} h + trajet)</Text>
        <Text>Durée estimée vers l'aéroport : ~{trajetMin} min</Text>
        {hasStroller ? <Text style={{ color: '#8a6d1a' }}>👶 Siège auto / poussette : taxi ou VTC équipé conseillé</Text> : null}
      </View>

      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        <Pressable
          onPress={() => router.push(`/trip/${id}/themes`)}
          style={{ flex: 1, minWidth: 140, padding: 14, borderRadius: 10, backgroundColor: '#2f5fd0' }}
        >
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>🎯 Thèmes</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push(`/trip/${id}/planning`)}
          style={{ flex: 1, minWidth: 140, padding: 14, borderRadius: 10, backgroundColor: '#111' }}
        >
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>📅 Planning</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push(`/trip/${id}/chat`)}
          style={{ flex: 1, minWidth: 140, padding: 14, borderRadius: 10, backgroundColor: '#1c7c3d' }}
        >
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>💬 Chatbot</Text>
        </Pressable>
        <Pressable
          onPress={() => router.push(`/trip/${id}/suggestions`)}
          style={{ flex: 1, minWidth: 140, padding: 14, borderRadius: 10, backgroundColor: '#6c4cc4' }}
        >
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>🧭 Suggestions</Text>
        </Pressable>
      </View>

      <View style={{ gap: 8 }}>
        {trip.status === 'brouillon' ? (
          <ActionBtn label="Marquer comme planifié" onPress={() => updateStatus({ status: 'planifie' })} dark />
        ) : null}
        {trip.status !== 'avorte' ? (
          <ActionBtn label="Marquer comme avorté" onPress={() => updateStatus({ status: 'avorte' })} />
        ) : (
          <ActionBtn label="Supprimer définitivement" onPress={remove} danger />
        )}
        {trip.archived_at === null ? (
          <ActionBtn label="Archiver" onPress={() => updateStatus({ archived_at: new Date().toISOString(), status: 'archive' })} />
        ) : (
          <ActionBtn label="Désarchiver" onPress={() => updateStatus({ archived_at: null, status: 'passe' })} />
        )}
      </View>
    </ScrollView>
  );
}

const card = {
  backgroundColor: '#f6f7f9',
  borderRadius: 12,
  padding: 16,
  gap: 4,
} as const;

const cardTitle = { fontSize: 15, fontWeight: '700', marginBottom: 4 } as const;

function ActionBtn({
  label,
  onPress,
  dark,
  danger,
}: {
  label: string;
  onPress: () => void;
  dark?: boolean;
  danger?: boolean;
}) {
  return (
    <Pressable
      onPress={onPress}
      style={{
        padding: 14,
        borderRadius: 10,
        backgroundColor: danger ? '#c0392b' : dark ? '#111' : '#f0f1f3',
      }}
    >
      <Text style={{ textAlign: 'center', fontWeight: '600', color: danger || dark ? '#fff' : '#111' }}>
        {label}
      </Text>
    </Pressable>
  );
}
