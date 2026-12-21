import test from 'node:test';
import assert from 'node:assert/strict';
import {
  recommendRoute,
  routeModeLabel,
  routeOptionErrors,
} from '../lib/routeRecommendation.ts';

function route(mode, durationMinutes, distanceMeters = 5000, vehicleTypes = []) {
  return {
    durationMinutes,
    distanceMeters,
    summary: null,
    transitLines: [],
    vehicleTypes,
    travelMode: mode,
    fare: null,
    fareStatus: 'operator_required',
  };
}

function ok(mode, durationMinutes, distanceMeters = 5000, vehicleTypes = []) {
  return { status: 'ok', route: route(mode, durationMinutes, distanceMeters, vehicleTypes) };
}

test('privilégie la marche pour une courte distance', () => {
  const recommendation = recommendRoute({
    WALK: ok('WALK', 20, 1500),
    TRANSIT: ok('TRANSIT', 10, 1800),
    DRIVE: ok('DRIVE', 5, 2000),
  });
  assert.equal(recommendation?.mode, 'WALK');
  assert.match(recommendation?.reason ?? '', /Distance courte/);
});

test('privilégie les transports locaux à Venise si le détour reste limité', () => {
  const recommendation = recommendRoute({
    WALK: ok('WALK', 90, 7000),
    TRANSIT: ok('TRANSIT', 40, 6000, ['FERRY']),
    DRIVE: ok('DRIVE', 20, 5000),
  }, true);
  assert.equal(recommendation?.mode, 'TRANSIT');
  assert.equal(routeModeLabel(
    recommendation.mode,
    recommendation.route,
    'Vaporetto (bateau-bus)',
  ), 'Bateau / vaporetto');
});

test('choisit la durée la plus courte ou un compromis explicite', () => {
  const fastest = recommendRoute({
    WALK: ok('WALK', 90, 7000),
    TRANSIT: ok('TRANSIT', 50, 6000),
    DRIVE: ok('DRIVE', 20, 5000),
  });
  assert.equal(fastest?.mode, 'DRIVE');
  const compromise = recommendRoute({
    WALK: ok('WALK', 90, 7000),
    TRANSIT: ok('TRANSIT', 25, 6000),
    DRIVE: ok('DRIVE', 20, 5000),
  });
  assert.equal(compromise?.mode, 'TRANSIT');
  assert.match(compromise?.reason ?? '', /compromis/);
});

test('signale les modes indisponibles et ne recommande rien sans route', () => {
  const options = {
    WALK: { status: 'unavailable', message: 'Marche indisponible' },
    TRANSIT: { status: 'unavailable', message: 'Transit indisponible' },
    DRIVE: { status: 'unavailable', message: 'Voiture indisponible' },
  };
  assert.equal(recommendRoute(options), null);
  assert.equal(routeOptionErrors(options).length, 3);
  assert.match(routeOptionErrors(options)[0], /À pied/);
});
