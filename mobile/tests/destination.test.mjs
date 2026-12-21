import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatCurrency,
  formatCurrencyForCode,
  formatCurrencyLabel,
  formatIndicativeTransportFare,
  formatRouteDuration,
  formatRouteFare,
  formatTransportDuration,
  formatTransportFare,
  getAirportTransfer,
  getDestinationProfile,
  getTransportDetails,
  localizeTransportMode,
} from '../lib/destination.ts';

test('Venise utilise les euros et les bateau-bus', () => {
  const profile = getDestinationProfile('Venise, Italie');
  assert.equal(profile.currencyCode, 'EUR');
  assert.equal(profile.currencySymbol, '€');
  assert.equal(profile.publicTransportMode, 'Vaporetto (bateau-bus)');
  assert.equal(getDestinationProfile('Burano').currencyCode, 'EUR');
  assert.equal(getDestinationProfile('San Marco').publicTransportMode, 'Vaporetto (bateau-bus)');
  assert.equal(getTransportDetails('boat', 'Venise').mode, 'Vaporetto (bateau-bus)');
  assert.equal(getTransportDetails('public', 'Venise').price, null);
  assert.equal(getTransportDetails('public', 'Venise').durationMin, null);
  assert.equal(getTransportDetails('walking', 'Venise').price, 0);
  assert.match(formatCurrency(18, 'Venise'), /18 .*€ \(EUR\)/);
});

test('les pays utilisant l’euro sont couverts', () => {
  const countries = [
    'Allemagne', 'Autriche', 'Belgique', 'Bulgarie', 'Chypre', 'Croatie',
    'Estonie', 'Finlande', 'France', 'Grèce', 'Irlande', 'Italie',
    'Lettonie', 'Lituanie', 'Luxembourg', 'Malte', 'Pays-Bas', 'Portugal',
    'Slovaquie', 'Slovénie', 'Espagne', 'Andorre', 'Monaco', 'Saint-Marin',
    'Vatican', 'Monténégro', 'Kosovo',
  ];
  for (const country of countries) {
    assert.equal(getDestinationProfile(country).currencyCode, 'EUR', country);
  }
});

test('les autres devises affichent leur code ISO', () => {
  assert.equal(formatCurrencyLabel('Tokyo'), '¥ (JPY)');
  assert.equal(formatCurrencyLabel('Bichkek'), 'SOM (KGS)');
  assert.equal(formatCurrencyLabel('Londres'), '£ (GBP)');
  assert.equal(formatCurrencyLabel('New York'), '$ (USD)');
  assert.equal(formatCurrencyLabel('Destination inconnue'), 'devise à préciser');
});

test('les estimations Routes utilisent la devise réellement retournée', () => {
  assert.match(
    formatRouteFare({ amount: 18.5, currencyCode: 'EUR' }, 'Venise'),
    /18,5 .*€ \(EUR\).*estimation Google Routes à confirmer/,
  );
  assert.match(formatCurrencyForCode(18.5, 'KGS'), /18,5 .*SOM \(KGS\)/);
  assert.match(formatRouteFare(null, 'Venise'), /tarif à vérifier.*EUR/);
});

test('les anciennes valeurs ne sont pas présentées comme confirmées', () => {
  assert.equal(localizeTransportMode('Métro', 'Venise'), 'Vaporetto (bateau-bus)');
  assert.equal(localizeTransportMode('Bus', 'Venise', 'Croisière'), 'Vaporetto (bateau-bus)');
  assert.equal(localizeTransportMode('À pied', 'Venise'), 'À pied');
  assert.doesNotMatch(formatTransportFare(300, 'Venise'), /300|¥/);
  assert.match(formatTransportFare(300, 'Venise'), /tarif à vérifier.*EUR/);
  assert.equal(formatTransportFare(0, 'Venise'), 'Gratuit');
  assert.equal(formatTransportDuration(25), 'durée à vérifier');
  assert.equal(formatTransportDuration(25, true), '~25 min');
  assert.equal(formatRouteDuration(25), '~25 min (Google Routes)');
});

test('le tarif indicatif de Venise est limité à VCE et Cannaregio', () => {
  const transfer = getAirportTransfer('Venise', 'Cannaregio', 'VCE');
  assert(transfer);
  assert.equal(transfer.price, 18);
  assert.equal(transfer.durationMin, null);
  assert.match(formatIndicativeTransportFare(transfer.price, 'Venise'), /18 .*€ \(EUR\).*indicatif à confirmer/);
  assert.equal(getAirportTransfer('Venise', 'Cannaregio', 'TSF'), null);
  assert.equal(getAirportTransfer('Venise', 'Cannaregio', null), null);
  assert.equal(getAirportTransfer('Venise', 'San Marco', 'VCE'), null);
  assert.equal(getAirportTransfer('Paris', 'Cannaregio', 'VCE'), null);
  assert.equal(getAirportTransfer('Burano', 'Cannaregio', 'VCE'), null);
});
