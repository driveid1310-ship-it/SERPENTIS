import dotenv from 'dotenv';
import mongoose from 'mongoose';
import axios from 'axios';
import path from 'path';
import { fileURLToPath, pathToFileURL } from 'url';
import PublicService, { type ServiceCategory } from '../models/PublicService.js';
import Place, { type PlaceCategory } from '../models/Place.js';

/**
 * Badlapur Pilot OpenStreetMap Overpass Seeder
 * Bounding box covers Badlapur Central, Badlapur East (Kulgaon, Katrap, Shirgaon),
 * and Badlapur West (Belavali, Manjarli, Hendrepada) without fabricating unverified entries.
 */
export const BADLAPUR_PILOT_BBOX = '19.120,73.190,19.210,73.285';
const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';

const serviceQueries: Partial<Record<ServiceCategory, string[]>> = {
  hospital: ['node["amenity"="hospital"]', 'node["amenity"="clinic"]'],
  police: ['node["amenity"="police"]'],
  'fire-station': ['node["amenity"="fire_station"]'],
  pharmacy: ['node["amenity"="pharmacy"]'],
  bank: ['node["amenity"="bank"]'],
  atm: ['node["amenity"="atm"]'],
  'bus-stop': ['node["highway"="bus_stop"]'],
  'railway-station': ['node["railway"="station"]'],
  'government-office': [
    'node["office"="government"]',
    'node["amenity"="townhall"]',
  ],
  parking: ['node["amenity"="parking"]'],
  'public-toilet': ['node["amenity"="toilets"]'],
  other: ['node["amenity"="school"]', 'node["amenity"="college"]'],
};

const placeQueries: Partial<Record<PlaceCategory, string[]>> = {
  fort: ['node["historic"="fort"]'],
  temple: ['node["amenity"="place_of_worship"]'],
  museum: ['node["tourism"="museum"]'],
  park: ['node["leisure"="park"]'],
  lake: ['node["natural"="water"]["water"="lake"]'],
  waterfall: ['node["waterway"="waterfall"]'],
  viewpoint: ['node["tourism"="viewpoint"]'],
};

function formatBadlapurAddress(tags: Record<string, string | undefined>): string {
  if (tags['addr:full']) return tags['addr:full'];
  const parts: string[] = [];
  if (tags['addr:housenumber']) parts.push(tags['addr:housenumber']);
  if (tags['addr:street']) parts.push(tags['addr:street']);
  if (tags['addr:suburb']) parts.push(tags['addr:suburb']);
  if (tags['addr:city']) parts.push(tags['addr:city']);
  return parts.length > 0 ? parts.join(', ') : 'Badlapur, Thane, Maharashtra';
}

function extractLonLat(el: any): [number, number] | null {
  if (el?.type === 'node' && typeof el.lon === 'number' && typeof el.lat === 'number') {
    return [el.lon, el.lat];
  }
  if (
    el?.center &&
    typeof el.center.lon === 'number' &&
    typeof el.center.lat === 'number'
  ) {
    return [el.center.lon, el.center.lat];
  }
  return null;
}

async function fetchOsmElements(queries: string[]): Promise<any[]> {
  if (queries.length === 0) return [];
  const queryBody = queries.map((q) => `${q}(${BADLAPUR_PILOT_BBOX});`).join('\n  ');
  const overpassQuery = `[out:json][timeout:90];\n(\n  ${queryBody}\n);\nout body;`;

  let attempts = 3;
  while (attempts > 0) {
    try {
      await new Promise((r) => setTimeout(r, 2500));
      const response = await axios.post(
        OVERPASS_URL,
        `data=${encodeURIComponent(overpassQuery)}`,
        {
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
            'User-Agent': 'Serpentis-Badlapur-Pilot/1.0',
          },
          timeout: 120000,
        },
      );
      return response.data?.elements || [];
    } catch (err: any) {
      attempts -= 1;
      console.error(
        `Overpass fetch error (attempts left ${attempts}): ${err?.message ?? err}`,
      );
      if (attempts === 0) return [];
      await new Promise((r) => setTimeout(r, 5000));
    }
  }
  return [];
}

export async function seedBadlapurFromOsm(): Promise<void> {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });

  if (!process.env.MONGO_URI) {
    throw new Error('MONGO_URI is required to run Badlapur OSM seed.');
  }

  await mongoose.connect(process.env.MONGO_URI);

  let serviceImported = 0;
  let serviceSkipped = 0;
  let placeImported = 0;
  let placeSkipped = 0;

  try {
    for (const [cat, queries] of Object.entries(serviceQueries)) {
      const category = cat as ServiceCategory;
      const elements = await fetchOsmElements(queries);
      for (const el of elements) {
        const name = typeof el?.tags?.name === 'string' ? el.tags.name.trim() : '';
        const coords = extractLonLat(el);
        if (!name || !coords) continue;

        const exists = await PublicService.findOne({ name, category }).lean();
        if (exists) {
          serviceSkipped += 1;
          continue;
        }

        await PublicService.create({
          name,
          category,
          address: formatBadlapurAddress(el.tags),
          phone: el.tags.phone || el.tags['contact:phone'] || '',
          isEmergency:
            category === 'hospital' ||
            category === 'police' ||
            category === 'fire-station' ||
            el.tags.emergency === 'yes',
          images: [],
          location: { type: 'Point', coordinates: coords },
        });
        serviceImported += 1;
      }
    }

    for (const [cat, queries] of Object.entries(placeQueries)) {
      const category = cat as PlaceCategory;
      const elements = await fetchOsmElements(queries);
      for (const el of elements) {
        const name = typeof el?.tags?.name === 'string' ? el.tags.name.trim() : '';
        const coords = extractLonLat(el);
        if (!name || !coords) continue;

        const exists = await Place.findOne({ name, category }).lean();
        if (exists) {
          placeSkipped += 1;
          continue;
        }

        await Place.create({
          name,
          description:
            el.tags.description ||
            el.tags.historic ||
            el.tags.tourism ||
            `${category} recorded on OpenStreetMap in the Badlapur pilot corridor.`,
          category,
          address: formatBadlapurAddress(el.tags),
          images: [],
          location: { type: 'Point', coordinates: coords },
        });
        placeImported += 1;
      }
    }

    console.log(
      `Badlapur OSM import finished. PublicServices: +${serviceImported} (${serviceSkipped} skipped); Places: +${placeImported} (${placeSkipped} skipped).`,
    );
  } finally {
    await mongoose.disconnect();
  }
}

const isEntrypoint =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isEntrypoint) {
  seedBadlapurFromOsm().catch((err) => {
    console.error('Badlapur seed failed:', err);
    process.exit(1);
  });
}
