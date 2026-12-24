import { useCallback, useEffect, useState } from 'react';
import { NEARBY_REPORTS_RADIUS_METERS } from '../config/map';
import {
  fetchNearbyPublicServices,
  fetchPublicServices,
  PlaceServiceError,
} from '../services/placeService';
import type { PublicService, ServiceCategory } from '../types/publicService';
import type { GeoJSONPoint } from '../types/report';

export type PlacesStatus = 'idle' | 'loading' | 'success' | 'empty' | 'error';

export interface UsePlacesOptions {
  location?: GeoJSONPoint | null;
  distanceMeters?: number;
  nearbyOnly?: boolean;
  searchQuery?: string;
}

interface UsePlacesResult {
  status: PlacesStatus;
  services: PublicService[];
  errorMessage: string | null;
  refetch: () => void;
}

export function usePlaces(
  category: ServiceCategory | null,
  options: UsePlacesOptions = {},
): UsePlacesResult {
  const {
    location = null,
    distanceMeters = NEARBY_REPORTS_RADIUS_METERS,
    nearbyOnly = false,
    searchQuery = '',
  } = options;
  const trimmedSearch = searchQuery.trim();

  const longitude = location?.coordinates?.[0];
  const latitude = location?.coordinates?.[1];
  const hasLocation = location !== null && location !== undefined;

  const [status, setStatus] = useState<PlacesStatus>(
    nearbyOnly && !hasLocation ? 'idle' : 'loading',
  );
  const [services, setServices] = useState<PublicService[]>([]);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [refetchIndex, setRefetchIndex] = useState(0);

  useEffect(() => {
    let isActive = true;

    if (nearbyOnly) {
      if (!hasLocation) {
        setServices([]);
        setStatus('idle');
        setErrorMessage(null);
        return () => {
          isActive = false;
        };
      }

      if (
        typeof longitude !== 'number' ||
        typeof latitude !== 'number' ||
        !Number.isFinite(longitude) ||
        !Number.isFinite(latitude) ||
        longitude < -180 ||
        longitude > 180 ||
        latitude < -90 ||
        latitude > 90
      ) {
        setServices([]);
        setStatus('error');
        setErrorMessage('The current location is invalid.');
        return () => {
          isActive = false;
        };
      }
    }

    setStatus('loading');
    setErrorMessage(null);

    const request =
      nearbyOnly &&
      !trimmedSearch &&
      typeof longitude === 'number' &&
      typeof latitude === 'number'
        ? fetchNearbyPublicServices(
            longitude,
            latitude,
            distanceMeters,
            category,
          )
        : fetchPublicServices(category, trimmedSearch);

    request
      .then((result) => {
        if (!isActive) {
          return;
        }
        setServices(result);
        setStatus(result.length === 0 ? 'empty' : 'success');
      })
      .catch((error: unknown) => {
        if (!isActive) {
          return;
        }
        setServices([]);
        setStatus('error');
        setErrorMessage(
          error instanceof PlaceServiceError
            ? error.message
            : 'Something went wrong while loading places.',
        );
      });

    return () => {
      isActive = false;
    };
  }, [category, distanceMeters, hasLocation, latitude, longitude, nearbyOnly, refetchIndex, trimmedSearch]);

  const refetch = useCallback(() => {
    setRefetchIndex((previous) => previous + 1);
  }, []);

  return { status, services, errorMessage, refetch };
}

export default usePlaces;
