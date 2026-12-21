export interface AirportTransferProfile {
  origin: string;
  destination: string;
  mode: string;
  price: number;
  priceSource: 'user_provided';
  durationMin: number | null;
}

export interface DestinationProfile {
  id: string;
  currencyCode: string | null;
  currencySymbol: string | null;
  publicTransportMode: string;
  boatTransportMode: string;
  walkingMode: string;
  airportTransfer: AirportTransferProfile | null;
}

export type TransportKind = 'walking' | 'public' | 'boat';

export interface TransportDetails {
  mode: string;
  price: number | null;
  durationMin: number | null;
}

const DEFAULT_PROFILE: DestinationProfile = {
  id: 'unknown',
  currencyCode: null,
  currencySymbol: null,
  publicTransportMode: 'Transport local',
  boatTransportMode: 'Bateau / navette',
  walkingMode: 'À pied',
  airportTransfer: null,
};

const VENICE_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'venice',
  currencyCode: 'EUR',
  currencySymbol: '€',
  publicTransportMode: 'Vaporetto (bateau-bus)',
  boatTransportMode: 'Vaporetto (bateau-bus)',
  airportTransfer: {
    origin: 'Aéroport de Venise-Marco-Polo (VCE), Venise, Italie',
    destination: 'Cannaregio, Venise, Italie',
    mode: 'Bateau-bus / vaporetto',
    price: 18,
    priceSource: 'user_provided',
    durationMin: null,
  },
};

const JAPAN_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'japan',
  currencyCode: 'JPY',
  currencySymbol: '¥',
  publicTransportMode: 'Métro / train',
};

const EURO_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'euro',
  currencyCode: 'EUR',
  currencySymbol: '€',
  publicTransportMode: 'Métro / bus',
};

const UK_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'uk',
  currencyCode: 'GBP',
  currencySymbol: '£',
  publicTransportMode: 'Métro / bus',
};

const US_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'us',
  currencyCode: 'USD',
  currencySymbol: '$',
  publicTransportMode: 'Métro / bus',
};

const KYRGYZ_PROFILE: DestinationProfile = {
  ...DEFAULT_PROFILE,
  id: 'kyrgyzstan',
  currencyCode: 'KGS',
  currencySymbol: 'SOM',
  publicTransportMode: 'Bus / marshroutka',
};

const EURO_ALIASES = [
  'allemagne', 'germany', 'deutschland',
  'autriche', 'austria', 'osterreich',
  'belgique', 'belgium', 'belgie', 'belgien',
  'bulgarie', 'bulgaria',
  'chypre', 'cyprus', 'kibris', 'kypros',
  'croatie', 'croatia', 'hrvatska',
  'estonie', 'estonia', 'eesti',
  'finlande', 'finland', 'suomi',
  'france',
  'grece', 'greece', 'ellada', 'hellas',
  'irlande', 'ireland', 'eire',
  'italie', 'italy', 'italia',
  'lettonie', 'latvia', 'latvija',
  'lituanie', 'lithuania', 'lietuva',
  'luxembourg', 'luxemburg',
  'malte', 'malta',
  'pays-bas', 'netherlands', 'hollande', 'holland', 'nederland',
  'portugal',
  'slovaquie', 'slovakia', 'slovensko',
  'slovenie', 'slovenia', 'slovenija',
  'espagne', 'spain', 'espana',
  'andorre', 'andorra',
  'monaco',
  'saint-marin', 'san marino',
  'vatican', 'vatican city', 'cite du vatican',
  'montenegro', 'crna gora',
  'kosovo',
  'paris', 'berlin', 'munich', 'vienne', 'vienna', 'bruxelles', 'brussels',
  'sofia', 'zagreb', 'nicosie', 'nicosia', 'tallinn', 'helsinki',
  'athenes', 'athens', 'dublin', 'rome', 'roma', 'riga', 'vilnius',
  'la valette', 'valletta', 'amsterdam', 'lisbonne', 'lisbon',
  'bratislava', 'ljubljana', 'madrid', 'barcelone', 'barcelona',
  'andorre-la-vieille', 'andorra la vella', 'podgorica', 'pristina',
];

const DESTINATION_RULES: { aliases: string[]; profile: DestinationProfile }[] = [
  { aliases: ['venise', 'venice', 'venezia', 'burano', 'murano', 'torcello', 'giudecca', 'san marco', 'rialto', 'cannaregio'], profile: VENICE_PROFILE },
  { aliases: ['kirghizistan', 'kyrgyzstan', 'kirghiz', 'kyrgyz', 'bishkek', 'bichkek', 'osh', 'jalal-abad', 'karakol'], profile: KYRGYZ_PROFILE },
  { aliases: ['tokyo', 'kyoto', 'osaka', 'japon', 'japan', 'hiroshima', 'nara', 'sapporo', 'fukuoka', 'yokohama'], profile: JAPAN_PROFILE },
  { aliases: ['londres', 'london', 'royaume-uni', 'uk', 'angleterre', 'ecosse', 'pays de galles'], profile: UK_PROFILE },
  { aliases: ['new york', 'etats-unis', 'usa', 'united states', 'los angeles', 'san francisco', 'miami', 'chicago', 'boston', 'washington', 'las vegas', 'orlando'], profile: US_PROFILE },
  { aliases: EURO_ALIASES, profile: EURO_PROFILE },
];

export function normalizeDestination(value: string | null | undefined): string {
  return (value ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i')
    .replace(/ø/g, 'o')
    .replace(/ß/g, 'ss')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function containsAlias(destination: string, alias: string): boolean {
  const normalizedAlias = normalizeDestination(alias);
  return normalizedAlias.length > 0 && ` ${destination} `.includes(` ${normalizedAlias} `);
}

export function getDestinationProfile(destination: string | null | undefined): DestinationProfile {
  const normalized = normalizeDestination(destination);
  const rule = DESTINATION_RULES.find(({ aliases }) =>
    aliases.some((alias) => containsAlias(normalized, alias)),
  );
  return rule?.profile ?? DEFAULT_PROFILE;
}

export function getAirportTransfer(
  destination: string | null | undefined,
  neighborhood: string | null | undefined,
  airportCode: string | null | undefined,
): AirportTransferProfile | null {
  const normalizedDestination = normalizeDestination(destination);
  if (!['venise', 'venice', 'venezia'].some((alias) => containsAlias(normalizedDestination, alias))) {
    return null;
  }
  const profile = getDestinationProfile(destination);
  if (!profile.airportTransfer) return null;
  if (!containsAlias(normalizeDestination(neighborhood), 'cannaregio')) return null;
  if (normalizeDestination(airportCode) !== 'vce') return null;
  return profile.airportTransfer;
}

export function getTransportDetails(
  kind: TransportKind,
  destination: string | null | undefined,
): TransportDetails {
  const profile = getDestinationProfile(destination);
  if (kind === 'walking') {
    return { mode: profile.walkingMode, price: 0, durationMin: null };
  }
  return {
    mode: kind === 'boat' ? profile.boatTransportMode : profile.publicTransportMode,
    price: null,
    durationMin: null,
  };
}

export function localizeTransportMode(
  mode: string | null | undefined,
  destination: string | null | undefined,
  activityTitle?: string | null,
): string {
  const profile = getDestinationProfile(destination);
  const normalizedMode = normalizeDestination(mode);
  const normalizedTitle = normalizeDestination(activityTitle);
  const isBoatActivity = /vaporetto|bateau|croisiere|navette|travers/.test(normalizedTitle);

  if (isBoatActivity || /vaporetto|bateau|croisiere|navette/.test(normalizedMode)) {
    return profile.boatTransportMode;
  }
  if (!normalizedMode) return profile.publicTransportMode;
  if (normalizedMode === 'a pied' || normalizedMode === 'walking') return profile.walkingMode;
  if (profile.id === 'venice' && /metro|bus|tram|train|transport local/.test(normalizedMode)) {
    return profile.publicTransportMode;
  }
  return mode?.trim() || profile.publicTransportMode;
}

export function formatCurrencyLabel(destination: string | null | undefined): string {
  const profile = getDestinationProfile(destination);
  if (profile.currencySymbol && profile.currencyCode) {
    return profile.currencySymbol === profile.currencyCode
      ? profile.currencyCode
      : `${profile.currencySymbol} (${profile.currencyCode})`;
  }
  return profile.currencyCode ?? profile.currencySymbol ?? 'devise à préciser';
}

export function formatTransportFare(
  price: number | null | undefined,
  destination: string | null | undefined,
): string {
  if (price === 0) return 'Gratuit';
  return `tarif à vérifier — ${formatCurrencyLabel(destination)}`;
}

export function formatTransportDuration(
  durationMin: number | null | undefined,
  verified = false,
): string {
  if (!verified || durationMin === null || durationMin === undefined) {
    return 'durée à vérifier';
  }
  return `~${Math.round(durationMin)} min`;
}

export function formatRouteDuration(durationMin: number | null | undefined): string {
  return durationMin === null || durationMin === undefined
    ? 'durée à vérifier'
    : `~${Math.round(durationMin)} min (Google Routes)`;
}

export function formatIndicativeTransportFare(
  amount: number,
  destination: string | null | undefined,
): string {
  return `${formatCurrency(amount, destination)} — tarif indicatif à confirmer`;
}

const CURRENCY_SYMBOLS: Record<string, string> = {
  EUR: '€',
  JPY: '¥',
  GBP: '£',
  USD: '$',
  KGS: 'SOM',
};

export function formatCurrencyForCode(
  amount: number,
  currencyCode: string,
  currencySymbol?: string | null,
): string {
  const code = currencyCode.trim().toUpperCase();
  const formattedAmount = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(amount);
  if (!code) return `${formattedAmount} (devise à préciser)`;
  const symbol = currencySymbol ?? CURRENCY_SYMBOLS[code];
  return symbol ? `${formattedAmount} ${symbol} (${code})` : `${formattedAmount} (${code})`;
}

export function formatRouteFare(
  fare: { amount: number; currencyCode: string } | null,
  destination: string | null | undefined,
): string {
  if (!fare) return formatTransportFare(null, destination);
  return `${formatCurrencyForCode(fare.amount, fare.currencyCode)} — estimation Google Routes à confirmer`;
}

export function formatCurrency(amount: number, destination: string | null | undefined): string {
  const profile = getDestinationProfile(destination);
  if (profile.currencyCode) {
    return formatCurrencyForCode(amount, profile.currencyCode, profile.currencySymbol);
  }
  const formattedAmount = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 2 }).format(amount);
  return `${formattedAmount} (devise à préciser)`;
}
