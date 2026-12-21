import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import {
  formatRouteDuration,
  formatRouteFare,
  getDestinationProfile,
} from '../lib/destination';
import {
  fetchRouteOptions,
  formatRouteDistance,
  getExcursionRouteInput,
  getResidencePoint,
  type RouteOptions,
} from '../lib/routes';
import {
  recommendRoute,
  routeModeLabel,
  routeOptionErrors,
  type RouteRecommendation,
} from '../lib/routeRecommendation';
import type { Excursion, Trip } from '../lib/types';

interface ExcursionRoutesProps {
  trip: Trip;
  excursions: Excursion[];
}

interface ExcursionComputation {
  options: RouteOptions;
  recommendation: RouteRecommendation | null;
  error: string | null;
}

export default function ExcursionRoutes({ trip, excursions }: ExcursionRoutesProps) {
  const [results, setResults] = useState<Record<string, ExcursionComputation>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [allLoading, setAllLoading] = useState(false);

  useEffect(() => {
    setResults({});
    setPending({});
    setAllLoading(false);
  }, [trip.id]);

  const calculate = async (excursion: Excursion) => {
    const input = getExcursionRouteInput(trip, excursion);
    if (!input) {
      setResults((current) => ({
        ...current,
        [excursion.id]: {
          options: {},
          recommendation: null,
          error: 'Renseigne le point de résidence et la destination de l’excursion.',
        },
      }));
      return;
    }
    setPending((current) => ({ ...current, [excursion.id]: true }));
    try {
      const options = await fetchRouteOptions(
        input.origin,
        input.destination,
        input.departureTime,
      );
      const profile = getDestinationProfile(input.destination);
      setResults((current) => ({
        ...current,
        [excursion.id]: {
          options,
          recommendation: recommendRoute(options, profile.id === 'venice'),
          error: null,
        },
      }));
    } catch {
      setResults((current) => ({
        ...current,
        [excursion.id]: {
          options: {},
          recommendation: null,
          error: 'Le calcul de cet itinéraire a échoué. Réessaye plus tard.',
        },
      }));
    } finally {
      setPending((current) => ({ ...current, [excursion.id]: false }));
    }
  };

  const calculateAll = async () => {
    setAllLoading(true);
    try {
      for (const excursion of excursions) await calculate(excursion);
    } finally {
      setAllLoading(false);
    }
  };

  if (excursions.length === 0) return null;

  const anyLoading = excursions.some((excursion) => pending[excursion.id]);
  const residence = getResidencePoint(trip);

  return (
    <View style={container}>
      <Text style={title}>🧭 Trajets des excursions</Text>
      <Text style={description}>
        Départ : {residence || 'point de résidence à renseigner'} → destination de chaque excursion. La comparaison à pied, transports en commun et voiture peut utiliser jusqu’à 3 appels Routes par excursion, uniquement à ta demande.
      </Text>
      <Pressable
        accessibilityRole="button"
        disabled={anyLoading || allLoading}
        onPress={calculateAll}
        style={[primaryButton, { opacity: anyLoading || allLoading ? 0.6 : 1 }]}
      >
        {allLoading ? <ActivityIndicator color="#fff" /> : (
          <Text style={primaryButtonText}>Comparer tous les trajets ({excursions.length})</Text>
        )}
      </Pressable>
      <Text style={note}>
        Le jour et l’heure de l’excursion sont transmis à Routes lorsqu’ils sont renseignés ; sinon Routes utilise l’horaire courant.
      </Text>
      {excursions.map((excursion) => {
        const input = getExcursionRouteInput(trip, excursion);
        const computation = results[excursion.id];
        const recommendation = computation?.recommendation;
        const loading = Boolean(pending[excursion.id]);
        const errors = computation ? routeOptionErrors(computation.options) : [];
        const routeDestination = input?.destination ?? excursion.destination;
        return (
          <View key={excursion.id} style={routeCard}>
            <Text style={excursionTitle}>{excursion.title}</Text>
            <Text style={routeText}>
              {input ? `${input.origin} → ${input.destination}` : 'Origine ou destination manquante'}
            </Text>
            {excursion.day_index !== null ? (
              <Text style={note}>
                Jour {excursion.day_index + 1}{excursion.start_time ? ` · ${excursion.start_time.slice(0, 5)}` : ''}
              </Text>
            ) : null}
            <Pressable
              accessibilityRole="button"
              disabled={anyLoading || allLoading}
              onPress={() => calculate(excursion)}
              style={[secondaryButton, { opacity: anyLoading || allLoading ? 0.6 : 1 }]}
            >
              {loading ? <ActivityIndicator color="#2f5fd0" /> : (
                <Text style={secondaryButtonText}>Comparer les modes</Text>
              )}
            </Pressable>
            {!computation ? (
              <Text style={note}>Distance : à calculer · Mode conseillé : à calculer · Temps de trajet : à calculer</Text>
            ) : null}
            {recommendation ? (
              <RouteDetails recommendation={recommendation} destination={routeDestination} />
            ) : null}
            {computation && !recommendation ? (
              <Text style={errorText}>Distance, mode conseillé et temps de trajet à vérifier.</Text>
            ) : null}
            {computation?.error ? (
              <Text selectable style={errorText}>{computation.error}</Text>
            ) : null}
            {errors.length > 0 ? (
              <Text selectable style={note}>{errors.join(' · ')}</Text>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}

function RouteDetails({
  recommendation,
  destination,
}: {
  recommendation: RouteRecommendation;
  destination: string;
}) {
  const { route, mode } = recommendation;
  const profile = getDestinationProfile(destination);
  const summary = route.summary ?? (
    route.transitLines.length > 0 ? route.transitLines.join(' · ') : null
  );
  return (
    <View style={{ gap: 3 }}>
      <Text style={resultText}>Distance : {formatRouteDistance(route.distanceMeters) ?? 'à vérifier'}</Text>
      <Text style={resultText}>Mode conseillé : {routeModeLabel(mode, route, profile.publicTransportMode)}</Text>
      <Text style={resultText}>Temps de trajet : {formatRouteDuration(route.durationMinutes)}</Text>
      <Text style={note}>{recommendation.reason}</Text>
      {summary ? <Text style={resultText}>Itinéraire : {summary}</Text> : null}
      {mode === 'TRANSIT' ? (
        <Text style={resultText}>Tarif : {formatRouteFare(route.fare, destination)}</Text>
      ) : mode === 'WALK' ? (
        <Text style={resultText}>Tarif : Gratuit</Text>
      ) : (
        <Text style={resultText}>Tarif : carburant et péages à vérifier</Text>
      )}
      {mode === 'WALK' ? (
        <Text style={note}>Itinéraire à pied en bêta Google : vérifie le chemin et sa sécurité.</Text>
      ) : null}
    </View>
  );
}

const container = {
  backgroundColor: '#fff',
  borderRadius: 12,
  padding: 13,
  gap: 10,
  borderWidth: 1,
  borderColor: '#e5e7eb',
} as const;

const title = { fontWeight: '700' } as const;
const description = { color: '#68707a', fontSize: 12, lineHeight: 17 } as const;
const note = { color: '#777', fontSize: 11, lineHeight: 16 } as const;
const routeCard = {
  borderTopWidth: 1,
  borderTopColor: '#edf0f2',
  paddingTop: 10,
  gap: 7,
} as const;
const excursionTitle = { fontWeight: '700', fontSize: 14 } as const;
const routeText = { color: '#444', fontSize: 12, lineHeight: 17 } as const;
const resultText = { color: '#555', fontSize: 12, lineHeight: 17 } as const;
const errorText = { color: '#c0392b', fontSize: 12, lineHeight: 17 } as const;
const primaryButton = {
  backgroundColor: '#2f5fd0',
  borderRadius: 9,
  padding: 11,
} as const;
const primaryButtonText = { color: '#fff', textAlign: 'center', fontWeight: '600' } as const;
const secondaryButton = {
  backgroundColor: '#eaf1ff',
  borderRadius: 8,
  padding: 9,
  alignSelf: 'flex-start',
} as const;
const secondaryButtonText = { color: '#2f5fd0', fontWeight: '600', fontSize: 12 } as const;
