import axios from 'axios';
import {
  getAllPublicServicesRequest,
  getNearbyPublicServicesRequest,
  getPublicServicesByCategoryRequest,
  searchPublicServicesRequest,
} from '../api/publicServices';
import type { PublicService, ServiceCategory } from '../types/publicService';

export class PlaceServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaceServiceError';
  }
}

function extractErrorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data as { message?: unknown } | undefined;

    if (
      data &&
      typeof data.message === 'string' &&
      data.message.trim().length > 0
    ) {
      return data.message;
    }

    if (!error.response) {
      return 'Unable to reach the server. Please check your connection and try again.';
    }
  }

  return fallback;
}

export async function fetchPublicServices(
  category: ServiceCategory | null,
  searchQuery?: string,
): Promise<PublicService[]> {
  try {
    const trimmedQuery = searchQuery?.trim() ?? '';
    const response = trimmedQuery
      ? await searchPublicServicesRequest(trimmedQuery)
      : category
        ? await getPublicServicesByCategoryRequest(category)
        : await getAllPublicServicesRequest();

    if (!response.success) {
      throw new PlaceServiceError(response.message);
    }

    const services = response.data.services;
    return trimmedQuery && category
      ? services.filter((service) => service.category === category)
      : services;
  } catch (error) {
    if (error instanceof PlaceServiceError) {
      throw error;
    }
    throw new PlaceServiceError(
      extractErrorMessage(
        error,
        'Unable to load public services. Please try again.',
      ),
    );
  }
}

export async function fetchNearbyPublicServices(
  longitude: number,
  latitude: number,
  distanceMeters: number,
  category: ServiceCategory | null = null,
): Promise<PublicService[]> {
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw new PlaceServiceError('Valid GPS coordinates are required.');
  }

  try {
    const response = await getNearbyPublicServicesRequest({
      lng: longitude,
      lat: latitude,
      distance: distanceMeters,
      limit: 50,
    });

    if (!response.success) {
      throw new PlaceServiceError(response.message);
    }

    const services = response.data.services ?? [];
    return category
      ? services.filter((service) => service.category === category)
      : services;
  } catch (error) {
    if (error instanceof PlaceServiceError) {
      throw error;
    }
    throw new PlaceServiceError(
      extractErrorMessage(
        error,
        'Unable to load nearby places. Please try again.',
      ),
    );
  }
}
