// server.ts
import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { GoogleGenAI } from "@google/genai";
var __filename = fileURLToPath(import.meta.url);
var __dirname = path.dirname(__filename);
var PORT = Number(process.env.PORT) || 3e3;
var IS_PROD = process.env.NODE_ENV === "production" || path.basename(__filename) === "server.js" || path.basename(process.argv[1] || "") === "server.js";
var GEMINI_API_KEY = process.env.GEMINI_API_KEY || "";
var aiClient = GEMINI_API_KEY ? new GoogleGenAI({
  apiKey: GEMINI_API_KEY,
  httpOptions: { headers: { "User-Agent": "aistudio-build" } }
}) : null;
var CITIES = [
  {
    id: "nosy-be",
    name: "Nosy Be",
    region: "Diana",
    tagline: "L\u2019\xEEle aux parfums \xB7 Plages, port & a\xE9roport",
    avgSpeedKmh: 28,
    center: { lat: -13.344, lng: 48.234 },
    places: [
      {
        id: "nb-hellville",
        cityId: "nosy-be",
        name: "Port de Hell-Ville",
        district: "Hell-Ville",
        category: "port",
        lat: -13.4046,
        lng: 48.2738,
        mapX: 545,
        mapY: 505
      },
      {
        id: "nb-ambatoloaka",
        cityId: "nosy-be",
        name: "Plage d\u2019Ambatoloaka",
        district: "C\xF4te Ouest",
        category: "beach",
        lat: -13.3688,
        lng: 48.2022,
        mapX: 300,
        mapY: 425
      },
      {
        id: "nb-madirokely",
        cityId: "nosy-be",
        name: "Madirokely",
        district: "C\xF4te Ouest",
        category: "beach",
        lat: -13.3563,
        lng: 48.1982,
        mapX: 280,
        mapY: 365
      },
      {
        id: "nb-dzamandzar",
        cityId: "nosy-be",
        name: "Dzamandzar",
        district: "Centre-Ouest",
        category: "center",
        lat: -13.3292,
        lng: 48.1979,
        mapX: 295,
        mapY: 285
      },
      {
        id: "nb-montpassot",
        cityId: "nosy-be",
        name: "Mont Passot",
        district: "Hauteurs",
        category: "landmark",
        lat: -13.3186,
        lng: 48.2335,
        mapX: 470,
        mapY: 255
      },
      {
        id: "nb-andilana",
        cityId: "nosy-be",
        name: "Baie d\u2019Andilana",
        district: "Nord",
        category: "beach",
        lat: -13.2496,
        lng: 48.1879,
        mapX: 320,
        mapY: 118
      },
      {
        id: "nb-fascene",
        cityId: "nosy-be",
        name: "A\xE9roport de Fascene",
        district: "Est",
        category: "airport",
        lat: -13.3121,
        lng: 48.3148,
        mapX: 745,
        mapY: 280
      },
      {
        id: "nb-ambondrona",
        cityId: "nosy-be",
        name: "Ambondrona",
        district: "C\xF4te Sud-Ouest",
        category: "hotel",
        lat: -13.3775,
        lng: 48.2116,
        mapX: 365,
        mapY: 468
      }
    ]
  },
  {
    id: "antananarivo",
    name: "Antananarivo",
    region: "Analamanga",
    tagline: "Centre-ville, hauts quartiers & Ivato",
    avgSpeedKmh: 21,
    center: { lat: -18.8792, lng: 47.5079 },
    places: [
      {
        id: "tana-analakely",
        cityId: "antananarivo",
        name: "Avenue de l\u2019Ind\xE9pendance",
        district: "Analakely",
        category: "center",
        lat: -18.9056,
        lng: 47.5226,
        mapX: 485,
        mapY: 360
      },
      {
        id: "tana-ivato",
        cityId: "antananarivo",
        name: "A\xE9roport d\u2019Ivato",
        district: "Ivato",
        category: "airport",
        lat: -18.7969,
        lng: 47.4788,
        mapX: 285,
        mapY: 120
      },
      {
        id: "tana-isoraka",
        cityId: "antananarivo",
        name: "Quartier Isoraka",
        district: "Isoraka",
        category: "hotel",
        lat: -18.9129,
        lng: 47.5162,
        mapX: 410,
        mapY: 415
      },
      {
        id: "tana-ivandry",
        cityId: "antananarivo",
        name: "Ivandry \xB7 Waterfront",
        district: "Ivandry",
        category: "center",
        lat: -18.8732,
        lng: 47.5305,
        mapX: 590,
        mapY: 245
      },
      {
        id: "tana-mahamasina",
        cityId: "antananarivo",
        name: "Stade de Mahamasina",
        district: "Mahamasina",
        category: "landmark",
        lat: -18.9204,
        lng: 47.5247,
        mapX: 495,
        mapY: 485
      },
      {
        id: "tana-ankorondrano",
        cityId: "antananarivo",
        name: "Ankorondrano",
        district: "Zone Nord",
        category: "center",
        lat: -18.8861,
        lng: 47.5218,
        mapX: 475,
        mapY: 285
      },
      {
        id: "tana-tanjombato",
        cityId: "antananarivo",
        name: "Tanjombato",
        district: "Sud",
        category: "landmark",
        lat: -18.9531,
        lng: 47.5228,
        mapX: 545,
        mapY: 560
      },
      {
        id: "tana-ambatoroka",
        cityId: "antananarivo",
        name: "Ambatoroka",
        district: "Est",
        category: "hotel",
        lat: -18.9219,
        lng: 47.5425,
        mapX: 705,
        mapY: 430
      }
    ]
  },
  {
    id: "toamasina",
    name: "Toamasina",
    region: "Atsinanana",
    tagline: "C\xF4te Est \xB7 Boulevard Joffre & Port",
    avgSpeedKmh: 27,
    center: { lat: -18.1492, lng: 49.4023 },
    places: [
      {
        id: "tmm-port",
        cityId: "toamasina",
        name: "Port de Toamasina",
        district: "Sud-Est",
        category: "port",
        lat: -18.1618,
        lng: 49.4192,
        mapX: 660,
        mapY: 490
      },
      {
        id: "tmm-joffre",
        cityId: "toamasina",
        name: "Boulevard Joffre",
        district: "Front de mer",
        category: "beach",
        lat: -18.1476,
        lng: 49.4139,
        mapX: 625,
        mapY: 360
      },
      {
        id: "tmm-bazarbe",
        cityId: "toamasina",
        name: "Bazar Be",
        district: "Centre",
        category: "center",
        lat: -18.1525,
        lng: 49.4034,
        mapX: 470,
        mapY: 390
      },
      {
        id: "tmm-airport",
        cityId: "toamasina",
        name: "A\xE9roport Ambalamanasy",
        district: "Nord",
        category: "airport",
        lat: -18.1095,
        lng: 49.3925,
        mapX: 410,
        mapY: 145
      },
      {
        id: "tmm-calypso",
        cityId: "toamasina",
        name: "H\xF4tel Calypso",
        district: "Bord de mer",
        category: "hotel",
        lat: -18.1338,
        lng: 49.4106,
        mapX: 590,
        mapY: 265
      },
      {
        id: "tmm-tanambao",
        cityId: "toamasina",
        name: "Tanambao V",
        district: "Ouest",
        category: "center",
        lat: -18.1499,
        lng: 49.3879,
        mapX: 295,
        mapY: 375
      }
    ]
  }
];
var VEHICLE_SPECS = {
  tuktuk: {
    label: "Tuk-Tuk",
    subtitle: "Rapide & \xE9conomique en ville",
    capacity: 3,
    baseAr: 3e3,
    perKmAr: 1400,
    baseEta: 3
  },
  confort: {
    label: "Confort",
    subtitle: "Berline climatis\xE9e",
    capacity: 4,
    baseAr: 6e3,
    perKmAr: 2200,
    baseEta: 5
  },
  suv: {
    label: "4x4 / Van",
    subtitle: "Plages, bagages & a\xE9roport",
    capacity: 6,
    baseAr: 1e4,
    perKmAr: 3e3,
    baseEta: 7
  },
  moto: {
    label: "Moto",
    subtitle: "Ultra rapide, 1 passager",
    capacity: 1,
    baseAr: 2e3,
    perKmAr: 1e3,
    baseEta: 2
  }
};
function findCity(cityId) {
  return CITIES.find((c) => c.id === cityId);
}
function findPlace(city, placeId) {
  return city.places.find((p) => p.id === placeId);
}
function haversineKm(a, b) {
  const toRad = (deg) => deg * Math.PI / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h = sinLat * sinLat + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  const straightKm = 2 * R * Math.asin(Math.sqrt(h));
  return Math.max(0.8, Number((straightKm * 1.28).toFixed(1)));
}
function roundToNearest500(value) {
  return Math.round(value / 500) * 500;
}
function computeEstimate(city, pickup, dropoff) {
  const distanceKm = haversineKm(pickup, dropoff);
  const durationMinutes = Math.max(
    4,
    Math.round(distanceKm / city.avgSpeedKmh * 60) + 2
  );
  const options = ["tuktuk", "confort", "suv", "moto"].map(
    (type) => {
      const spec = VEHICLE_SPECS[type];
      const distanceFareAr = roundToNearest500(distanceKm * spec.perKmAr);
      const totalFareAr = spec.baseAr + distanceFareAr;
      return {
        type,
        label: spec.label,
        subtitle: spec.subtitle,
        capacity: spec.capacity,
        etaMinutes: spec.baseEta + (city.id === "antananarivo" ? 2 : 0),
        distanceKm,
        durationMinutes: type === "tuktuk" ? durationMinutes + 2 : Math.max(4, durationMinutes),
        baseFareAr: spec.baseAr,
        distanceFareAr,
        totalFareAr
      };
    }
  );
  return {
    cityId: city.id,
    pickup,
    dropoff,
    distanceKm,
    durationMinutes,
    currency: "MGA",
    options,
    generatedAt: (/* @__PURE__ */ new Date()).toISOString()
  };
}
function isValidCityId(value) {
  return typeof value === "string" && CITIES.some((c) => c.id === value);
}
async function startServer() {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "16kb" }));
  app.use((_req, res, next) => {
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    next();
  });
  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      service: "nosyride-api",
      externalProviders: {
        aiConfigured: Boolean(aiClient)
      },
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  app.post("/api/ai/estimate", async (req, res) => {
    if (!aiClient) {
      res.status(503).json({
        error: "Service d\u2019estimation IA non configur\xE9 sur le serveur."
      });
      return;
    }
    const { cityId, pickupId, dropoffId, language, peakSurchargePct, nightSurchargePct, rainSurchargePct, localContextNote } = req.body ?? {};
    if (!isValidCityId(cityId)) {
      res.status(400).json({ error: "Ville invalide." });
      return;
    }
    if (typeof pickupId !== "string" || typeof dropoffId !== "string" || pickupId === dropoffId) {
      res.status(400).json({ error: "Points de d\xE9part et de destination distincts requis." });
      return;
    }
    const city = findCity(cityId);
    const pickup = findPlace(city, pickupId);
    const dropoff = findPlace(city, dropoffId);
    if (!pickup || !dropoff) {
      res.status(404).json({ error: "Lieu introuvable dans cette ville." });
      return;
    }
    const baseEstimate = computeEstimate(city, pickup, dropoff);
    const safeLang = typeof language === "string" && /^(fr|en|mg|de|ar|it|ru|zh)$/.test(language) ? language : "fr";
    const clampPct = (v) => typeof v === "number" && Number.isFinite(v) ? Math.min(80, Math.max(0, v)) : 0;
    const peakPct = clampPct(peakSurchargePct);
    const nightPct = clampPct(nightSurchargePct);
    const rainPct = clampPct(rainSurchargePct);
    const safeNote = typeof localContextNote === "string" ? localContextNote.trim().slice(0, 220) : "";
    try {
      const prompt = [
        `Ville: ${city.name} (${city.region}), Madagascar.`,
        `D\xE9part: ${pickup.name} (${pickup.district}).`,
        `Arriv\xE9e: ${dropoff.name} (${dropoff.district}).`,
        `Distance estim\xE9e: ${baseEstimate.distanceKm} km, dur\xE9e: ~${baseEstimate.durationMinutes} min.`,
        `Tarifs de base (MGA): ${baseEstimate.options.map((o) => `${o.type}=${o.totalFareAr} Ar`).join(", ")}.`,
        `Majorations configur\xE9es: pointe +${peakPct}%, nuit +${nightPct}%, pluie +${rainPct}%.`,
        safeNote ? `Contexte local admin: ${safeNote}` : "",
        `R\xE9ponds STRICTEMENT en JSON et r\xE9dige summary/tip dans la langue code "${safeLang}".`
      ].filter(Boolean).join("\n");
      const interaction = await aiClient.interactions.create({
        model: "gemini-helium",
        input: prompt,
        system_instruction: "Tu es l\u2019assistant de tarification locale de nosyRide \xE0 Madagascar. Recommande le v\xE9hicule le plus adapt\xE9 (tuktuk, confort, suv, moto), un tarif r\xE9aliste en Ariary (multiple de 500) proche des tarifs de base, une fourchette min/max, un r\xE9sum\xE9 concis et un conseil pratique local.",
        generation_config: { thinking_level: "low" },
        store: false,
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: {
            type: "object",
            properties: {
              recommendedVehicle: {
                type: "string",
                enum: ["tuktuk", "confort", "suv", "moto"]
              },
              suggestedFareAr: { type: "integer" },
              rangeMinAr: { type: "integer" },
              rangeMaxAr: { type: "integer" },
              summary: { type: "string" },
              tip: { type: "string" }
            },
            required: [
              "recommendedVehicle",
              "suggestedFareAr",
              "rangeMinAr",
              "rangeMaxAr",
              "summary",
              "tip"
            ]
          }
        }
      });
      const raw = interaction.output_text?.trim();
      if (!raw) {
        res.status(502).json({ error: "R\xE9ponse IA vide." });
        return;
      }
      const parsed = JSON.parse(raw);
      res.json({
        ...parsed,
        source: "gemini"
      });
    } catch (error) {
      console.error("[nosyRide AI estimate error]", error instanceof Error ? error.message : error);
      res.status(502).json({
        error: "Estimation IA momentan\xE9ment indisponible. Utilisez le tarif hors-ligne."
      });
    }
  });
  app.get("/api/cities", (_req, res) => {
    res.json({ cities: CITIES });
  });
  app.get("/api/places/search", (req, res) => {
    const cityParam = typeof req.query.city === "string" ? req.query.city : "nosy-be";
    const rawQuery = typeof req.query.q === "string" ? req.query.q : "";
    const query = rawQuery.trim().slice(0, 80).toLowerCase();
    const city = findCity(cityParam);
    if (!city) {
      res.status(400).json({ error: "Ville non reconnue." });
      return;
    }
    const matches = query ? city.places.filter(
      (p) => p.name.toLowerCase().includes(query) || p.district.toLowerCase().includes(query)
    ) : city.places;
    res.json({ cityId: city.id, query, places: matches });
  });
  app.post("/api/estimates", (req, res) => {
    const { cityId, pickupId, dropoffId } = req.body ?? {};
    if (!isValidCityId(cityId)) {
      res.status(400).json({ error: "Ville invalide." });
      return;
    }
    if (typeof pickupId !== "string" || typeof dropoffId !== "string") {
      res.status(400).json({ error: "Points de d\xE9part et d\u2019arriv\xE9e requis." });
      return;
    }
    if (pickupId === dropoffId) {
      res.status(400).json({
        error: "Le point de d\xE9part et la destination doivent \xEAtre diff\xE9rents."
      });
      return;
    }
    const city = findCity(cityId);
    const pickup = findPlace(city, pickupId);
    const dropoff = findPlace(city, dropoffId);
    if (!pickup || !dropoff) {
      res.status(404).json({ error: "Lieu introuvable dans cette ville." });
      return;
    }
    res.json(computeEstimate(city, pickup, dropoff));
  });
  app.use("/api", (_req, res) => {
    res.status(404).json({ error: "Point de terminaison API introuvable." });
  });
  if (!IS_PROD) {
    app.get("/manifest.webmanifest", (_req, res) => {
      const manifestPath = path.resolve(__dirname, "public", "manifest.webmanifest");
      if (fs.existsSync(manifestPath)) {
        res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
        res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
        res.sendFile(manifestPath);
      } else {
        res.status(404).end();
      }
    });
    app.get("/sw.js", (_req, res) => {
      res.setHeader("Content-Type", "application/javascript; charset=utf-8");
      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate");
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
});`
      );
    });
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false
      },
      plugins: [
        {
          name: "nosyride-disable-hmr-ws",
          enforce: "post",
          transform(code, id) {
            if (id.includes("/vite/dist/client/client.mjs")) {
              return code.replace(
                "await wsTransport.connect(handlers);",
                "return;"
              );
            }
          }
        }
      ],
      appType: "spa"
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    if (fs.existsSync(distPath)) {
      app.use(
        express.static(distPath, {
          index: false,
          setHeaders(res, filePath) {
            const base = path.basename(filePath);
            if (base === "manifest.webmanifest") {
              res.setHeader("Content-Type", "application/manifest+json; charset=utf-8");
            }
            if (base === "index.html" || base === "sw.js" || base === "manifest.webmanifest" || base.startsWith("workbox-")) {
              res.setHeader(
                "Cache-Control",
                "no-store, no-cache, must-revalidate, proxy-revalidate"
              );
              res.setHeader("Pragma", "no-cache");
              res.setHeader("Expires", "0");
            } else if (filePath.includes(`${path.sep}assets${path.sep}`)) {
              res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
            }
          }
        })
      );
      app.get("*", (_req, res) => {
        res.setHeader(
          "Cache-Control",
          "no-store, no-cache, must-revalidate, proxy-revalidate"
        );
        res.setHeader("Pragma", "no-cache");
        res.setHeader("Expires", "0");
        const indexPath = path.join(distPath, "index.html");
        const cleanEnv = (val) => (val || "").trim().replace(/^['"]|['"]$/g, "").trim();
        const publicSupabaseUrl = cleanEnv(process.env.SUPABASE_URL);
        const rawPublishableKey = cleanEnv(process.env.SUPABASE_PUBLISHABLE_KEY);
        const isSecretKey = rawPublishableKey.startsWith("sb_secret_");
        if (isSecretKey) {
          console.error(
            "[nosyRide] SUPABASE_PUBLISHABLE_KEY contient une cl\xE9 secr\xE8te (sb_secret_). Injection refus\xE9e par s\xE9curit\xE9."
          );
        }
        const publicSupabasePublishableKey = isSecretKey ? "" : rawPublishableKey;
        if (fs.existsSync(indexPath) && (publicSupabaseUrl || publicSupabasePublishableKey)) {
          const safeJson = JSON.stringify({
            supabaseUrl: publicSupabaseUrl,
            supabasePublishableKey: publicSupabasePublishableKey
          }).replace(/</g, "\\u003c");
          const html = fs.readFileSync(indexPath, "utf-8").replace(
            "</head>",
            `<script>window.__NOSYRIDE_CONFIG__=${safeJson};</script></head>`
          );
          res.type("html").send(html);
          return;
        }
        res.sendFile(indexPath);
      });
    }
  }
  app.use((err, _req, res, _next) => {
    console.error("[nosyRide API error]", err.message);
    if (!res.headersSent) {
      res.status(500).json({ error: "Erreur interne du serveur." });
    }
  });
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`nosyRide server listening on http://localhost:${PORT}`);
  });
}
startServer().catch((err) => {
  console.error("Failed to start nosyRide server:", err);
  process.exit(1);
});
