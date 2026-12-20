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
import {
  formatCurrencyLabel,
  formatIndicativeTransportFare,
  formatRouteDuration,
  formatRouteFare,
  formatTransportFare,
  getAirportTransfer,
  getDestinationProfile,
} from '../../lib/destination';
import {
  fetchTransitRoute,
  getAirportRouteInput,
  routeDepartureTime,
  type TransitRouteResult,
} from '../../lib/routes';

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

function addMinutes(iso: string, min: number) {
  return new Date(new Date(iso).getTime() + min * 60000);
}

function routeDuration(result: TransitRouteResult | null): number | null {
  return result?.status === 'ok' ? result.route.durationMinutes : null;
}

function formatDistance(distanceMeters: number | null): string | null {
  if (distanceMeters === null) return null;
  return `${(distanceMeters / 1000).toFixed(1).replace('.', ',')} km`;
}

export default function TripDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const [trip, setTrip] = useState<Trip | null>(null);
  const [travelers, setTravelers] = useState<Traveler[]>([]);
  const [forecast, setForecast] = useState<DayForecast[] | null>(null);
  const [arrivalRoute, setArrivalRoute] = useState<TransitRouteResult | null>(null);
  const [departureRoute, setDepartureRoute] = useState<TransitRouteResult | null>(null);
  const [routesLoading, setRoutesLoading] = useState(false);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setArrivalRoute(null);
    setDepartureRoute(null);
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

  const calculateAirportRoutes = async () => {
    if (!trip) return;
    const input = getAirportRouteInput(trip);
    setRoutesLoading(true);
    setArrivalRoute(null);
    setDepartureRoute(null);
    const [arrival, departure] = await Promise.all([
      fetchTransitRoute(
        input.origin,
        input.destination,
        routeDepartureTime(trip.arrival_datetime),
      ),
      fetchTransitRoute(
        input.destination,
        input.origin,
        routeDepartureTime(trip.return_departure_datetime),
      ),
    ]);
    setArrivalRoute(arrival);
    setDepartureRoute(departure);
    setRoutesLoading(false);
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
  const destinationProfile = getDestinationProfile(trip.destination);
  const airportTransfer = getAirportTransfer(
    trip.destination,
    trip.neighborhood,
    trip.airport_code,
  );
  const arrivalDuration = routeDuration(arrivalRoute);
  const departureDuration = routeDuration(departureRoute);
  const arrivalFare = arrivalRoute?.status === 'ok' ? arrivalRoute.route.fare : null;
  const departureFare = departureRoute?.status === 'ok' ? departureRoute.route.fare : null;
  const arrivalTrajetMin = arrivalDuration === null
    ? null
    : arrivalDuration + (hasStroller ? 15 : 0);
  const departureTrajetMin = departureDuration === null
    ? null
    : departureDuration + (hasStroller ? 15 : 0);

  const departLogement = trip.return_departure_datetime && departureTrajetMin !== null
    ? minusMinutes(
      trip.return_departure_datetime,
      MARGE_ENREGISTREMENT_H * 60 + departureTrajetMin,
    )
    : null;
  const departAeroportisse = trip.arrival_datetime && arrivalTrajetMin !== null
    ? addMinutes(trip.arrival_datetime, arrivalTrajetMin)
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
        <Text style={{ color: '#555' }}>💱 Devise : {formatCurrencyLabel(trip.destination)}</Text>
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

      <Pressable
        accessibilityRole="button"
        disabled={routesLoading}
        onPress={calculateAirportRoutes}
        style={{ backgroundColor: '#2f5fd0', borderRadius: 10, padding: 14, opacity: routesLoading ? 0.7 : 1 }}
      >
        {routesLoading ? <ActivityIndicator color="#fff" /> : (
          <Text style={{ color: '#fff', textAlign: 'center', fontWeight: '600' }}>
            🧭 Calculer les trajets aéroport avec Google Routes
          </Text>
        )}
      </Pressable>
      <Text style={{ color: '#777', fontSize: 12, marginTop: -10 }}>
        Google Routes fournit l’itinéraire et la durée, et parfois une estimation du tarif. Vérifiez toujours le tarif auprès de l’opérateur.
      </Text>

      <View style={card}>
        <Text style={cardTitle}>🛬 Arrivée</Text>
        <Text>Atterrissage : {fmt(trip.arrival_datetime)}</Text>
        <Text>
          Départ de l'aéroport conseillé : {departAeroportisse ? fmt(departAeroportisse.toISOString()) : 'à déterminer après calcul du trajet'}
        </Text>
        <Text>
          Mode : {airportTransfer?.mode ?? destinationProfile.publicTransportMode} vers {trip.neighborhood ?? trip.destination}
        </Text>
        <Text>Durée : {formatRouteDuration(arrivalDuration)}</Text>
        {arrivalRoute?.status === 'ok' && arrivalRoute.route.distanceMeters !== null ? (
          <Text>Distance : {formatDistance(arrivalRoute.route.distanceMeters)}</Text>
        ) : null}
        {arrivalRoute?.status === 'ok' && arrivalRoute.route.summary ? (
          <Text style={{ color: '#555', fontSize: 12 }}>Itinéraire : {arrivalRoute.route.summary}</Text>
        ) : null}
        {arrivalFare ? (
          <Text style={{ color: '#555', fontSize: 12 }}>
            Tarif Google Routes : {formatRouteFare(arrivalFare, trip.destination)}
          </Text>
        ) : null}
        {airportTransfer ? (
          <Text style={{ color: '#8a6d1a', fontSize: 12 }}>
            Tarif indicatif utilisateur : {formatIndicativeTransportFare(airportTransfer.price, trip.destination)} (non vérifié)
          </Text>
        ) : !arrivalFare ? (
          <Text style={{ color: '#666', fontSize: 12 }}>
            Tarif : {formatTransportFare(null, trip.destination)}
          </Text>
        ) : null}
        {arrivalRoute?.status === 'unavailable' ? (
          <Text style={{ color: '#8a6d1a', fontSize: 12 }}>{arrivalRoute.message}</Text>
        ) : null}
        {hasStroller ? <Text style={{ color: '#8a6d1a' }}>👶 Poussette : prévoir +15 min et modes compatibles</Text> : null}
      </View>

      <View style={card}>
        <Text style={cardTitle}>🛫 Départ</Text>
        <Text>Décollage : {fmt(trip.return_departure_datetime)}</Text>
        <Text>
          Départ du logement conseillé : {departLogement ? `${fmt(departLogement.toISOString())} (marge ${MARGE_ENREGISTREMENT_H} h + trajet)` : 'à déterminer après calcul du trajet'}
        </Text>
        <Text>
          Mode : {airportTransfer?.mode ?? destinationProfile.publicTransportMode} vers l'aéroport
        </Text>
        <Text>Durée : {formatRouteDuration(departureDuration)}</Text>
        {departureRoute?.status === 'ok' && departureRoute.route.distanceMeters !== null ? (
          <Text>Distance : {formatDistance(departureRoute.route.distanceMeters)}</Text>
        ) : null}
        {departureRoute?.status === 'ok' && departureRoute.route.summary ? (
          <Text style={{ color: '#555', fontSize: 12 }}>Itinéraire : {departureRoute.route.summary}</Text>
        ) : null}
        {departureFare ? (
          <Text style={{ color: '#555', fontSize: 12 }}>
            Tarif Google Routes : {formatRouteFare(departureFare, trip.destination)}
          </Text>
        ) : (
          <Text style={{ color: '#666', fontSize: 12 }}>
            Tarif : {formatTransportFare(null, trip.destination)}
          </Text>
        )}
        {departureRoute?.status === 'unavailable' ? (
          <Text style={{ color: '#8a6d1a', fontSize: 12 }}>{departureRoute.message}</Text>
        ) : null}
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
