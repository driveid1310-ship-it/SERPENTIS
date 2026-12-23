import type { LocationContext } from '../services/data-providers/types.js';
import { escapeRegex } from './regex.js';

const EARTH_RADIUS_KM = 6378.1;
const CITY_GEO_FALLBACK_RADIUS_KM = 25;

/**
 * Builds a MongoDB filter matching civic/environmental reports belonging to the target city.
 * - Matches explicit `locationMeta.city` case-insensitively when present.
 * - Falls back to a 25 km geospatial radius ONLY when `locationMeta.city` is absent/empty
 *   so legacy coordinates in other cities do not leak across city dashboards or analytics.
 */
export function buildCityReportFilter(
  location: Pick<LocationContext, 'city' | 'latitude' | 'longitude'>,
): Record<string, unknown> {
  const cityRegex = new RegExp(`^${escapeRegex(location.city.trim())}$`, 'i');
  return {
    $or: [
      { 'locationMeta.city': cityRegex },
      {
        $and: [
          {
            $or: [
              { 'locationMeta.city': { $exists: false } },
              { 'locationMeta.city': null },
              { 'locationMeta.city': '' },
            ],
          },
          {
            location: {
              $geoWithin: {
                $centerSphere: [
                  [location.longitude, location.latitude],
                  CITY_GEO_FALLBACK_RADIUS_KM / EARTH_RADIUS_KM,
                ],
              },
            },
          },
        ],
      },
    ],
  };
}

/**
 * In-memory city match predicate equivalent to `buildCityReportFilter` for unit/fallback checks.
 */
export function doesReportMatchCity(
  report: {
    locationMeta?: { city?: string | null | undefined } | undefined;
    location?: { coordinates?: number[] | undefined } | undefined;
  },
  location: Pick<LocationContext, 'city' | 'latitude' | 'longitude'>,
): boolean {
  const metaCity = report.locationMeta?.city?.trim();
  if (metaCity) {
    return metaCity.toLowerCase() === location.city.trim().toLowerCase();
  }
  const coords = report.location?.coordinates;
  if (!coords || coords.length < 2) return false;
  const [lon, lat] = coords;
  if (typeof lon !== 'number' || typeof lat !== 'number') return false;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat - location.latitude);
  const dLon = toRad(lon - location.longitude);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(location.latitude)) *
      Math.cos(toRad(lat)) *
      Math.sin(dLon / 2) ** 2;
  const distKm = EARTH_RADIUS_KM * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return distKm <= CITY_GEO_FALLBACK_RADIUS_KM;
}
