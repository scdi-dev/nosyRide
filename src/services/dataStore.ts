import type {
  AppUser,
  ChatRoom,
  City,
  CityId,
  DisputeTicket,
  EncryptedMessage,
  EstimateResponse,
  FleetVehicle,
  InviteCode,
  Place,
  PlatformConfig,
  PromoCode,
  RideBooking,
  SavedPlace,
  VehicleOption,
  VehicleType,
} from '../types/ride';

export interface PlatformDataState {
  users: AppUser[];
  vehicles: FleetVehicle[];
  inviteCodes: InviteCode[];
  promoCodes: PromoCode[];
  disputes: DisputeTicket[];
  rides: RideBooking[];
  chatRooms: ChatRoom[];
  messages: EncryptedMessage[];
  savedPlaces: SavedPlace[];
  config: PlatformConfig;
}

/**
 * Référentiel géographique statique des lieux de Nosy Be pour le rendu de la carte
 * et le calcul de distance (aucune donnée métier ni mock utilisateur).
 */
export const OFFLINE_CITIES: City[] = [
  {
    id: 'nosy-be',
    name: 'Nosy Be',
    region: 'Diana',
    tagline: 'L’île aux parfums · Plages, port & aéroport',
    avgSpeedKmh: 28,
    center: {lat: -13.344, lng: 48.234},
    places: [
      {
        id: 'nb-hellville',
        cityId: 'nosy-be',
        name: 'Port de Hell-Ville',
        district: 'Hell-Ville',
        category: 'port',
        lat: -13.4046,
        lng: 48.2738,
        mapX: 545,
        mapY: 505,
      },
      {
        id: 'nb-ambatoloaka',
        cityId: 'nosy-be',
        name: 'Plage d’Ambatoloaka',
        district: 'Côte Ouest',
        category: 'beach',
        lat: -13.3688,
        lng: 48.2022,
        mapX: 300,
        mapY: 425,
      },
      {
        id: 'nb-madirokely',
        cityId: 'nosy-be',
        name: 'Madirokely',
        district: 'Côte Ouest',
        category: 'beach',
        lat: -13.3563,
        lng: 48.1982,
        mapX: 280,
        mapY: 365,
      },
      {
        id: 'nb-dzamandzar',
        cityId: 'nosy-be',
        name: 'Dzamandzar',
        district: 'Centre-Ouest',
        category: 'center',
        lat: -13.3292,
        lng: 48.1979,
        mapX: 295,
        mapY: 285,
      },
      {
        id: 'nb-montpassot',
        cityId: 'nosy-be',
        name: 'Mont Passot',
        district: 'Hauteurs',
        category: 'landmark',
        lat: -13.3186,
        lng: 48.2335,
        mapX: 470,
        mapY: 255,
      },
      {
        id: 'nb-andilana',
        cityId: 'nosy-be',
        name: 'Baie d’Andilana',
        district: 'Nord',
        category: 'beach',
        lat: -13.2496,
        lng: 48.1879,
        mapX: 320,
        mapY: 118,
      },
      {
        id: 'nb-fascene',
        cityId: 'nosy-be',
        name: 'Aéroport de Fascene',
        district: 'Est',
        category: 'airport',
        lat: -13.3121,
        lng: 48.3148,
        mapX: 745,
        mapY: 280,
      },
      {
        id: 'nb-ambondrona',
        cityId: 'nosy-be',
        name: 'Ambondrona',
        district: 'Côte Sud-Ouest',
        category: 'hotel',
        lat: -13.3775,
        lng: 48.2116,
        mapX: 365,
        mapY: 468,
      },
    ],
  },
];

export const DEFAULT_CONFIG: PlatformConfig = {
  fareRules: {
    tuktuk: {
      label: 'Bajaj / Tuk-Tuk',
      subtitle: 'Rapide & économique en ville',
      capacity: 3,
      baseAr: 3000,
      perKmAr: 1400,
      baseEta: 3,
    },
    confort: {
      label: 'Taxi Confort',
      subtitle: 'Berline climatisée',
      capacity: 4,
      baseAr: 6000,
      perKmAr: 2200,
      baseEta: 5,
    },
    suv: {
      label: '4x4 / Van',
      subtitle: 'Plages, bagages & aéroport',
      capacity: 6,
      baseAr: 10000,
      perKmAr: 3000,
      baseEta: 7,
    },
    moto: {
      label: 'Moto Express',
      subtitle: 'Ultra rapide, 1 passager',
      capacity: 1,
      baseAr: 2000,
      perKmAr: 1000,
      baseEta: 2,
    },
  },
  defaultDriverCommissionPct: 12,
  defaultPartnerCommissionPct: 8,
  enabledLanguages: {
    fr: true,
    en: true,
    mg: true,
    de: true,
    ar: true,
    it: true,
    ru: true,
    zh: true,
  },
  aiSettings: {
    enabled: true,
    peakSurchargePct: 15,
    nightSurchargePct: 25,
    rainSurchargePct: 20,
    localContextNote:
      'Trafic dense à Hell-Ville entre 11h et 13h, transfert aéroport Fascene fréquent en fin de journée.',
  },
};

export const EMPTY_PLATFORM_STATE: PlatformDataState = {
  users: [],
  vehicles: [],
  inviteCodes: [],
  promoCodes: [],
  disputes: [],
  rides: [],
  chatRooms: [],
  messages: [],
  savedPlaces: [],
  config: DEFAULT_CONFIG,
};

function haversineKm(a: Place, b: Place): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return Math.max(0.8, Number((2 * R * Math.asin(Math.sqrt(h)) * 1.28).toFixed(1)));
}

function roundToNearest500(value: number): number {
  return Math.round(value / 500) * 500;
}

/** Calcul pur de l'estimation tarifaire à partir des règles de tarif actives */
export function computeLocalEstimate(
  cityId: CityId,
  pickup: Place,
  dropoff: Place,
  config: PlatformConfig,
  avgSpeedKmh = 28,
): EstimateResponse {
  const distanceKm = haversineKm(pickup, dropoff);
  const durationMinutes = Math.max(4, Math.round((distanceKm / avgSpeedKmh) * 60) + 2);

  const options: VehicleOption[] = (
    ['tuktuk', 'confort', 'suv', 'moto'] as VehicleType[]
  ).map((type) => {
    const rule = config.fareRules[type];
    const distanceFareAr = roundToNearest500(distanceKm * rule.perKmAr);
    return {
      type,
      label: rule.label,
      subtitle: rule.subtitle,
      capacity: rule.capacity,
      etaMinutes: rule.baseEta + (cityId === 'antananarivo' ? 2 : 0),
      distanceKm,
      durationMinutes:
        type === 'tuktuk'
          ? durationMinutes + 2
          : type === 'moto'
            ? Math.max(3, durationMinutes - 3)
            : durationMinutes,
      baseFareAr: rule.baseAr,
      distanceFareAr,
      totalFareAr: rule.baseAr + distanceFareAr,
    };
  });

  return {
    cityId,
    pickup,
    dropoff,
    distanceKm,
    durationMinutes,
    currency: 'MGA',
    options,
    generatedAt: new Date().toISOString(),
  };
}
