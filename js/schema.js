/**
 * Zamknięty, rozszerzalny schemat danych dla „Ostrołęka Dostępna”
 * Oparty bezpośrednio na założeniach projektu „Więcej niż możliwe” (Wydarzenie 1 + sekcja 4.H).
 */

export const OSTROLEKA_CENTER = [53.0852, 21.5755];
export const DEFAULT_ZOOM = 14;

/** 8 zamkniętych typów punktów (7 kategorii z pkt 4.H + bariera z Wydarzenia 1) */
export const CATEGORIES = [
  { id: 'instytucja', label: 'Instytucja', icon: '🏛️', color: '#0f4c81' },
  { id: 'lokal', label: 'Lokal', icon: '☕', color: '#b45309' },
  { id: 'kultura', label: 'Kultura', icon: '🎭', color: '#7c3aed' },
  { id: 'sport', label: 'Sport', icon: '🏊', color: '#047857' },
  { id: 'edukacja', label: 'Edukacja', icon: '📚', color: '#1d4ed8' },
  { id: 'uslugi', label: 'Usługi', icon: '🛍️', color: '#0f766e' },
  { id: 'przestrzen_publiczna', label: 'Przestrzeń publiczna', icon: '🌳', color: '#15803d' },
  { id: 'bariera', label: 'Bariera / przeszkoda', icon: '⚠️', color: '#b91c1c' },
];

export const CATEGORY_MAP = Object.fromEntries(CATEGORIES.map((c) => [c.id, c]));

/** 8 parametrów dostępności (Tak / Nie / Nie dotyczy) — dokładnie z pkt 4.H */
export const ACCESSIBILITY_FEATURES = [
  { id: 'stepFreeEntrance', label: 'Wejście bez schodów', shortLabel: 'Bez schodów', icon: '🚪' },
  { id: 'ramp', label: 'Podjazd', shortLabel: 'Podjazd', icon: '♿' },
  { id: 'elevator', label: 'Winda', shortLabel: 'Winda', icon: '🛗' },
  { id: 'accessibleToilet', label: 'Dostępna toaleta', shortLabel: 'Toaleta', icon: '🚻' },
  { id: 'accessibleParking', label: 'Miejsce parkingowe (koperta)', shortLabel: 'Parking', icon: '🅿️' },
  { id: 'inductionLoop', label: 'Pętla indukcyjna', shortLabel: 'Pętla indukcyjna', icon: '👂' },
  { id: 'easyToRead', label: 'Materiały łatwe do czytania (ETR)', shortLabel: 'ETR', icon: '📖' },
  { id: 'assistanceDog', label: 'Wejście z psem asystującym', shortLabel: 'Pies asystujący', icon: '🐕‍🦺' },
];

export const FEATURE_VALUE_LABELS = {
  yes: 'Tak',
  no: 'Nie',
  na: 'Nie dotyczy',
};

export function createEmptyFeatures() {
  const obj = {};
  for (const f of ACCESSIBILITY_FEATURES) {
    obj[f.id] = 'na';
  }
  return obj;
}

export function formatFeatureValue(val) {
  return FEATURE_VALUE_LABELS[val] || 'Brak danych';
}
