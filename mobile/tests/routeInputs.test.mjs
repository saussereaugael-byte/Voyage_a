import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getExcursionDepartureTime,
  getExcursionDestination,
  getExcursionRouteInput,
  getResidencePoint,
  routeDepartureTime,
} from '../lib/routeInputs.ts';

const now = Date.parse('2099-01-01T00:00:00.000Z');
const trip = {
  destination: 'Venise, Italie',
  neighborhood: 'Cannaregio',
  residence_address: null,
  departure_datetime: '2099-05-10T08:00:00.000Z',
};

test('construit le trajet résidence vers la destination de l’excursion', () => {
  const input = getExcursionRouteInput(trip, {
    destination: 'Burano',
    neighborhood: null,
    day_index: 2,
    start_time: '09:30:00',
  }, now);
  assert(input);
  assert.equal(input.origin, 'Cannaregio, Venise, Italie');
  assert.equal(input.destination, 'Burano');
  const expected = new Date(trip.departure_datetime);
  expected.setDate(expected.getDate() + 2);
  expected.setHours(9, 30, 0, 0);
  assert.equal(input.departureTime, expected.toISOString());
});

test('applique la même origine à toutes les excursions sans utiliser leur quartier comme départ', () => {
  const first = getExcursionRouteInput(trip, {
    destination: 'Venise, Italie',
    neighborhood: 'San Marco',
    day_index: null,
    start_time: null,
  }, now);
  const second = getExcursionRouteInput(trip, {
    destination: 'Murano',
    neighborhood: null,
    day_index: null,
    start_time: null,
  }, now);
  assert(first);
  assert(second);
  assert.equal(first.origin, second.origin);
  assert.equal(first.origin, 'Cannaregio, Venise, Italie');
  assert.equal(first.destination, 'San Marco, Venise, Italie');
  assert.equal(second.destination, 'Murano');
  assert.equal(first.departureTime, undefined);
});

test('utilise l’adresse exacte du logement en priorité', () => {
  const input = getExcursionRouteInput({
    ...trip,
    residence_address: '12 rue des Tests, 75000 Paris, France',
  }, {
    destination: 'Burano',
    neighborhood: null,
    day_index: null,
    start_time: null,
  }, now);
  assert(input);
  assert.equal(input.origin, '12 rue des Tests, 75000 Paris, France');
  assert.equal(getResidencePoint({ ...trip, residence_address: '   ' }), 'Cannaregio, Venise, Italie');
});

test('utilise la ville comme repli et évite les localités dupliquées', () => {
  assert.equal(getResidencePoint({ destination: 'Venise', neighborhood: null, residence_address: null }), 'Venise');
  assert.equal(getExcursionDestination({ destination: 'Burano', neighborhood: 'Burano' }), 'Burano');
  assert.equal(getExcursionRouteInput({ ...trip, destination: ' ' }, {
    destination: 'Burano',
    neighborhood: null,
    day_index: null,
    start_time: null,
  }, now), null);
});

test('ne transmet pas un horaire passé ou incomplet', () => {
  assert.equal(routeDepartureTime('2020-01-01T00:00:00.000Z', now), undefined);
  assert.equal(getExcursionDepartureTime(trip, {
    day_index: null,
    start_time: '09:30:00',
  }, now), undefined);
  assert.equal(getExcursionDepartureTime(trip, {
    day_index: 1,
    start_time: '25:90:00',
  }, now), undefined);
});
