import 'dotenv/config';
import express, {Request, Response, NextFunction} from 'express';
import fs from 'fs';
import path from 'path';
import {fileURLToPath} from 'url';
import {GoogleGenAI} from '@google/genai';
import type {
  City,
  CityId,
  EstimateResponse,
  Place,
  VehicleOption,
  VehicleType,
} from './src/types/ride.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD =
  process.env.NODE_ENV === 'production' ||
  path.basename(__filename) === 'server.js' ||
  path.basename(process.argv[1] || '') === 'server.js';

// Clé Gemini injectée automatiquement par l'environnement serveur AI Studio
const GEMINI_API_KEY = process.env.GEMINI_API_KEY || '';

const aiClient = GEMINI_API_KEY
  ? new GoogleGenAI({
      apiKey: GEMINI_API_KEY,
      httpOptions: {headers: {'User-Agent': 'aistudio-build'}},
    })
  : null;

const CITIES: City[] = [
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
  {
    id: 'antananarivo',
    name: 'Antananarivo',
    region: 'Analamanga',
    tagline: 'Centre-ville, hauts quartiers & Ivato',
    avgSpeedKmh: 21,
    center: {lat: -18.8792, lng: 47.5079},
    places: [
      {
        id: 'tana-analakely',
        cityId: 'antananarivo',
        name: 'Avenue de l’Indépendance',
        district: 'Analakely',
        category: 'center',
        lat: -18.9056,
        lng: 47.5226,
        mapX: 485,
        mapY: 360,
      },
      {
        id: 'tana-ivato',
        cityId: 'antananarivo',
        name: 'Aéroport d’Ivato',
        district: 'Ivato',
        category: 'airport',
        lat: -18.7969,
        lng: 47.4788,
        mapX: 285,
        mapY: 120,
      },
      {
        id: 'tana-isoraka',
        cityId: 'antananarivo',
        name: 'Quartier Isoraka',
        district: 'Isoraka',
        category: 'hotel',
        lat: -18.9129,
        lng: 47.5162,
        mapX: 410,
        mapY: 415,
      },
      {
        id: 'tana-ivandry',
        cityId: 'antananarivo',
        name: 'Ivandry · Waterfront',
        district: 'Ivandry',
        category: 'center',
        lat: -18.8732,
        lng: 47.5305,
        mapX: 590,
        mapY: 245,
      },
      {
        id: 'tana-mahamasina',
        cityId: 'antananarivo',
        name: 'Stade de Mahamasina',
        district: 'Mahamasina',
        category: 'landmark',
        lat: -18.9204,
        lng: 47.5247,
        mapX: 495,
        mapY: 485,
      },
      {
        id: 'tana-ankorondrano',
        cityId: 'antananarivo',
        name: 'Ankorondrano',
        district: 'Zone Nord',
        category: 'center',
        lat: -18.8861,
        lng: 47.5218,
        mapX: 475,
        mapY: 285,
      },
      {
        id: 'tana-tanjombato',
        cityId: 'antananarivo',
        name: 'Tanjombato',
        district: 'Sud',
        category: 'landmark',
        lat: -18.9531,
        lng: 47.5228,
        mapX: 545,
        mapY: 560,
      },
      {
        id: 'tana-ambatoroka',
        cityId: 'antananarivo',
        name: 'Ambatoroka',
        district: 'Est',
        category: 'hotel',
        lat: -18.9219,
        lng: 47.5425,
        mapX: 705,
        mapY: 430,
      },
    ],
  },
  {
    id: 'toamasina',
    name: 'Toamasina',
    region: 'Atsinanana',
    tagline: 'Côte Est · Boulevard Joffre & Port',
    avgSpeedKmh: 27,
    center: {lat: -18.1492, lng: 49.4023},
    places: [
      {
        id: 'tmm-port',
        cityId: 'toamasina',
        name: 'Port de Toamasina',
        district: 'Sud-Est',
        category: 'port',
        lat: -18.1618,
        lng: 49.4192,
        mapX: 660,
        mapY: 490,
      },
      {
        id: 'tmm-joffre',
        cityId: 'toamasina',
        name: 'Boulevard Joffre',
        district: 'Front de mer',
        category: 'beach',
        lat: -18.1476,
        lng: 49.4139,
        mapX: 625,
        mapY: 360,
      },
      {
        id: 'tmm-bazarbe',
        cityId: 'toamasina',
        name: 'Bazar Be',
        district: 'Centre',
        category: 'center',
        lat: -18.1525,
        lng: 49.4034,
        mapX: 470,
        mapY: 390,
      },
      {
        id: 'tmm-airport',
        cityId: 'toamasina',
        name: 'Aéroport Ambalamanasy',
        district: 'Nord',
        category: 'airport',
        lat: -18.1095,
        lng: 49.3925,
        mapX: 410,
        mapY: 145,
      },
      {
        id: 'tmm-calypso',
        cityId: 'toamasina',
        name: 'Hôtel Calypso',
        district: 'Bord de mer',
        category: 'hotel',
        lat: -18.1338,
        lng: 49.4106,
        mapX: 590,
        mapY: 265,
      },
      {
        id: 'tmm-tanambao',
        cityId: 'toamasina',
        name: 'Tanambao V',
        district: 'Ouest',
        category: 'center',
        lat: -18.1499,
        lng: 49.3879,
        mapX: 295,
        mapY: 375,
      },
    ],
  },
];

const VEHICLE_SPECS: Record<
  VehicleType,
  {label: string; subtitle: string; capacity: number; baseAr: number; perKmAr: number; baseEta: number}
> = {
  tuktuk: {
    label: 'Tuk-Tuk',
    subtitle: 'Rapide & économique en ville',
    capacity: 3,
    baseAr: 3000,
    perKmAr: 1400,
    baseEta: 3,
  },
  confort: {
    label: 'Confort',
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
    label: 'Moto',
    subtitle: 'Ultra rapide, 1 passager',
    capacity: 1,
    baseAr: 2000,
    perKmAr: 1000,
    baseEta: 2,
  },
};

function findCity(cityId: string): City | undefined {
  return CITIES.find((c) => c.id === cityId);
}

function findPlace(city: City, placeId: string): Place | undefined {
  return city.places.find((p) => p.id === placeId);
}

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
  const straightKm = 2 * R * Math.asin(Math.sqrt(h));
  // Facteur de détour routier réel
  return Math.max(0.8, Number((straightKm * 1.28).toFixed(1)));
}

function roundToNearest500(value: number): number {
  return Math.round(value / 500) * 500;
}

function computeEstimate(city: City, pickup: Place, dropoff: Place): EstimateResponse {
  const distanceKm = haversineKm(pickup, dropoff);
  const durationMinutes = Math.max(
    4,
    Math.round((distanceKm / city.avgSpeedKmh) * 60) + 2,
  );

  const options: VehicleOption[] = (
    ['tuktuk', 'confort', 'suv', 'moto'] as VehicleType[]
  ).map(
    (type) => {
      const spec = VEHICLE_SPECS[type];
      const distanceFareAr = roundToNearest500(distanceKm * spec.perKmAr);
      const totalFareAr = spec.baseAr + distanceFareAr;
      return {
        type,
        label: spec.label,
        subtitle: spec.subtitle,
        capacity: spec.capacity,
        etaMinutes: spec.baseEta + (city.id === 'antananarivo' ? 2 : 0),
        distanceKm,
        durationMinutes:
          type === 'tuktuk' ? durationMinutes + 2 : Math.max(4, durationMinutes),
        baseFareAr: spec.baseAr,
        distanceFareAr,
        totalFareAr,
      };
    },
  );

  return {
    cityId: city.id,
    pickup,
    dropoff,
    distanceKm,
    durationMinutes,
    currency: 'MGA',
    options,
    generatedAt: new Date().toISOString(),
  };
}

function isValidCityId(value: unknown): value is CityId {
  return typeof value === 'string' && CITIES.some((c) => c.id === value);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({limit: '16kb'}));

  // En-têtes de sécurité standards (sans X-Frame-Options pour compatibilité iframe)
  app.use((_req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  // Vérification de santé (aucune clé secrète exposée)
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({
      ok: true,
      service: 'nosyride-api',
      externalProviders: {
        aiConfigured: Boolean(aiClient),
      },
      timestamp: new Date().toISOString(),
    });
  });

  // Estimation tarifaire assistée par IA (Gemini) côté serveur uniquement
  app.post('/api/ai/estimate', async (req: Request, res: Response) => {
    if (!aiClient) {
      res.status(503).json({
        error: 'Service d’estimation IA non configuré sur le serveur.',
      });
      return;
    }

    const {cityId, pickupId, dropoffId, language, peakSurchargePct, nightSurchargePct, rainSurchargePct, localContextNote} =
      req.body ?? {};

    if (!isValidCityId(cityId)) {
      res.status(400).json({error: 'Ville invalide.'});
      return;
    }
    if (typeof pickupId !== 'string' || typeof dropoffId !== 'string' || pickupId === dropoffId) {
      res.status(400).json({error: 'Points de départ et de destination distincts requis.'});
      return;
    }

    const city = findCity(cityId)!;
    const pickup = findPlace(city, pickupId);
    const dropoff = findPlace(city, dropoffId);
    if (!pickup || !dropoff) {
      res.status(404).json({error: 'Lieu introuvable dans cette ville.'});
      return;
    }

    const baseEstimate = computeEstimate(city, pickup, dropoff);
    const safeLang =
      typeof language === 'string' && /^(fr|en|mg|de|ar|it|ru|zh)$/.test(language)
        ? language
        : 'fr';
    const clampPct = (v: unknown) =>
      typeof v === 'number' && Number.isFinite(v) ? Math.min(80, Math.max(0, v)) : 0;
    const peakPct = clampPct(peakSurchargePct);
    const nightPct = clampPct(nightSurchargePct);
    const rainPct = clampPct(rainSurchargePct);
    const safeNote =
      typeof localContextNote === 'string' ? localContextNote.trim().slice(0, 220) : '';

    try {
      const prompt = [
        `Ville: ${city.name} (${city.region}), Madagascar.`,
        `Départ: ${pickup.name} (${pickup.district}).`,
        `Arrivée: ${dropoff.name} (${dropoff.district}).`,
        `Distance estimée: ${baseEstimate.distanceKm} km, durée: ~${baseEstimate.durationMinutes} min.`,
        `Tarifs de base (MGA): ${baseEstimate.options.map((o) => `${o.type}=${o.totalFareAr} Ar`).join(', ')}.`,
        `Majorations configurées: pointe +${peakPct}%, nuit +${nightPct}%, pluie +${rainPct}%.`,
        safeNote ? `Contexte local admin: ${safeNote}` : '',
        `Réponds STRICTEMENT en JSON et rédige summary/tip dans la langue code "${safeLang}".`,
      ]
        .filter(Boolean)
        .join('\n');

      const interaction = await aiClient.interactions.create({
        model: 'gemini-helium',
        input: prompt,
        system_instruction:
          'Tu es l’assistant de tarification locale de nosyRide à Madagascar. Recommande le véhicule le plus adapté (tuktuk, confort, suv, moto), un tarif réaliste en Ariary (multiple de 500) proche des tarifs de base, une fourchette min/max, un résumé concis et un conseil pratique local.',
        generation_config: {thinking_level: 'low'},
        store: false,
        response_format: {
          type: 'text',
          mime_type: 'application/json',
          schema: {
            type: 'object',
            properties: {
              recommendedVehicle: {
                type: 'string',
                enum: ['tuktuk', 'confort', 'suv', 'moto'],
              },
              suggestedFareAr: {type: 'integer'},
              rangeMinAr: {type: 'integer'},
              rangeMaxAr: {type: 'integer'},
              summary: {type: 'string'},
              tip: {type: 'string'},
            },
            required: [
              'recommendedVehicle',
              'suggestedFareAr',
              'rangeMinAr',
              'rangeMaxAr',
              'summary',
              'tip',
            ],
          },
        },
      });

      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({error: 'Réponse IA vide.'});
        return;
      }

      const parsed = JSON.parse(raw);
      res.json({
        ...parsed,
        source: 'gemini',
      });
    } catch (error) {
      console.error('[nosyRide AI estimate error]', error instanceof Error ? error.message : error);
      res.status(502).json({
        error: 'Estimation IA momentanément indisponible. Utilisez le tarif hors-ligne.',
      });
    }
  });

  // Catalogue des villes et points de prise en charge
  app.get('/api/cities', (_req: Request, res: Response) => {
    res.json({cities: CITIES});
  });

  // Recherche de lieux côté serveur (point de relais prêt pour un futur geocoding externe)
  app.get('/api/places/search', (req: Request, res: Response) => {
    const cityParam = typeof req.query.city === 'string' ? req.query.city : 'nosy-be';
    const rawQuery = typeof req.query.q === 'string' ? req.query.q : '';
    const query = rawQuery.trim().slice(0, 80).toLowerCase();

    const city = findCity(cityParam);
    if (!city) {
      res.status(400).json({error: 'Ville non reconnue.'});
      return;
    }

    const matches = query
      ? city.places.filter(
          (p) =>
            p.name.toLowerCase().includes(query) ||
            p.district.toLowerCase().includes(query),
        )
      : city.places;

    res.json({cityId: city.id, query, places: matches});
  });

  // Estimation tarifaire sécurisée côté serveur
  app.post('/api/estimates', (req: Request, res: Response) => {
    const {cityId, pickupId, dropoffId} = req.body ?? {};

    if (!isValidCityId(cityId)) {
      res.status(400).json({error: 'Ville invalide.'});
      return;
    }
    if (typeof pickupId !== 'string' || typeof dropoffId !== 'string') {
      res.status(400).json({error: 'Points de départ et d’arrivée requis.'});
      return;
    }
    if (pickupId === dropoffId) {
      res.status(400).json({
        error: 'Le point de départ et la destination doivent être différents.',
      });
      return;
    }

    const city = findCity(cityId)!;
    const pickup = findPlace(city, pickupId);
    const dropoff = findPlace(city, dropoffId);

    if (!pickup || !dropoff) {
      res.status(404).json({error: 'Lieu introuvable dans cette ville.'});
      return;
    }

    res.json(computeEstimate(city, pickup, dropoff));
  });

  // Réponse 404 propre pour routes API inconnues
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({error: 'Point de terminaison API introuvable.'});
  });

  // Intégration Vite en dev / fichiers statiques en production
  if (!IS_PROD) {
    // Servir manifest.webmanifest avec le bon MIME type même en dev
    app.get('/manifest.webmanifest', (_req: Request, res: Response) => {
      const manifestPath = path.resolve(__dirname, 'public', 'manifest.webmanifest');
      if (fs.existsSync(manifestPath)) {
        res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        res.sendFile(manifestPath);
      } else {
        res.status(404).end();
      }
    });

    // En dev, tout ancien Service Worker installé doit se purger et se désinscrire immédiatement
    app.get('/sw.js', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.send(
        `self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
    await self.registration.unregister();
    const clients = await self.clients.matchAll({ type: 'window' });
    clients.forEach((client) => client.navigate(client.url));
  })());
});`,
      );
    });

    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      plugins: [
        {
          name: 'nosyride-disable-hmr-ws',
          enforce: 'post',
          transform(code, id) {
            if (id.includes('/vite/dist/client/client.mjs')) {
              return code.replace(
                'await wsTransport.connect(handlers);',
                'return;',
              );
            }
          },
        },
      ],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (base === 'manifest.webmanifest') {
              res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
            }
            if (
              base === 'index.html' ||
              base === 'sw.js' ||
              base === 'manifest.webmanifest' ||
              base.startsWith('workbox-')
            ) {
              res.setHeader(
                'Cache-Control',
                'no-store, no-cache, must-revalidate, proxy-revalidate',
              );
              res.setHeader('Pragma', 'no-cache');
              res.setHeader('Expires', '0');
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          },
        }),
      );
      app.get('*', (_req: Request, res: Response) => {
        res.setHeader(
          'Cache-Control',
          'no-store, no-cache, must-revalidate, proxy-revalidate',
        );
        res.setHeader('Pragma', 'no-cache');
        res.setHeader('Expires', '0');
        const indexPath = path.join(distPath, 'index.html');
        const cleanEnv = (val: string | undefined) =>
          (val || '').trim().replace(/^['"]|['"]$/g, '').trim();
        const publicSupabaseUrl = cleanEnv(process.env.SUPABASE_URL);
        const rawPublishableKey = cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY);
        const isSecretKey = rawPublishableKey.startsWith('sb_secret_');
        if (isSecretKey) {
          console.error(
            '[nosyRide] SUPABASE_PUBLISHABLE_KEY contient une clé secrète (sb_secret_). Injection refusée par sécurité.',
          );
        }
        const publicSupabasePublishableKey = isSecretKey ? '' : rawPublishableKey;
        if (
          fs.existsSync(indexPath) &&
          (publicSupabaseUrl || publicSupabasePublishableKey)
        ) {
          const safeJson = JSON.stringify({
            supabaseUrl: publicSupabaseUrl,
            supabasePublishableKey: publicSupabasePublishableKey,
          }).replace(/</g, '\\u003c');
          const html = fs
            .readFileSync(indexPath, 'utf-8')
            .replace(
              '</head>',
              `<script>window.__NOSYRIDE_CONFIG__=${safeJson};</script></head>`,
            );
          res.type('html').send(html);
          return;
        }
        res.sendFile(indexPath);
      });
    }
  }

  // Gestion d'erreurs Express sans fuite de pile d'exécution
  app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[nosyRide API error]', err.message);
    if (!res.headersSent) {
      res.status(500).json({error: 'Erreur interne du serveur.'});
    }
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`nosyRide server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start nosyRide server:', err);
  process.exit(1);
});
