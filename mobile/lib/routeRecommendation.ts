import type {
  RouteOptions,
  RouteTravelMode,
  TransitRoute,
} from './routes';

export interface RouteRecommendation {
  mode: RouteTravelMode;
  route: TransitRoute;
  reason: string;
}

export const ROUTE_MODE_LABELS: Record<RouteTravelMode, string> = {
  WALK: 'À pied',
  TRANSIT: 'Transports en commun',
  DRIVE: 'Voiture / taxi',
};

const MODES: RouteTravelMode[] = ['WALK', 'TRANSIT', 'DRIVE'];

function availableRoutes(options: RouteOptions): RouteRecommendation[] {
  return MODES.flatMap((mode) => {
    const result = options[mode];
    return result?.status === 'ok'
      ? [{ mode, route: result.route, reason: '' }]
      : [];
  });
}

export function recommendRoute(
  options: RouteOptions,
  preferTransit = false,
): RouteRecommendation | null {
  const available = availableRoutes(options);
  if (available.length === 0) return null;
  const walking = available.find((option) => option.mode === 'WALK');
  if (
    walking && walking.route.distanceMeters !== null &&
    walking.route.distanceMeters <= 2000 && walking.route.durationMinutes <= 30
  ) {
    return {
      ...walking,
      reason: 'Distance courte : la marche est privilégiée.',
    };
  }
  const fastestDuration = Math.min(
    ...available.map((option) => option.route.durationMinutes),
  );
  const transit = available.find((option) => option.mode === 'TRANSIT');
  if (
    preferTransit && transit &&
    transit.route.durationMinutes <= fastestDuration + 30
  ) {
    return {
      ...transit,
      reason: 'Transports locaux privilégiés pour cette destination, avec un écart de durée limité.',
    };
  }
  const nearFastest = available.filter(
    (option) => option.route.durationMinutes <= fastestDuration + 15,
  );
  const transitCompromise = nearFastest.find((option) => option.mode === 'TRANSIT');
  if (transitCompromise && nearFastest.length > 1) {
    return {
      ...transitCompromise,
      reason: 'Bon compromis entre la durée et l’usage des transports en commun.',
    };
  }
  const fastest = available.reduce((current, option) =>
    option.route.durationMinutes < current.route.durationMinutes ? option : current
  );
  return {
    ...fastest,
    reason: 'Durée la plus courte parmi les options Routes disponibles.',
  };
}

export function routeModeLabel(
  mode: RouteTravelMode,
  route: TransitRoute,
  publicTransportMode?: string,
): string {
  if (mode === 'WALK') return ROUTE_MODE_LABELS.WALK;
  if (mode === 'DRIVE') return ROUTE_MODE_LABELS.DRIVE;
  if (route.vehicleTypes.includes('FERRY')) return 'Bateau / vaporetto';
  return publicTransportMode ?? ROUTE_MODE_LABELS.TRANSIT;
}

export function routeOptionErrors(options: RouteOptions): string[] {
  return MODES.flatMap((mode) => {
    const result = options[mode];
    return result?.status === 'unavailable'
      ? [`${ROUTE_MODE_LABELS[mode]} : ${result.message}`]
      : [];
  });
}
