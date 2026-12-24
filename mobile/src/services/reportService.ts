import axios from 'axios';
import type { Asset } from 'react-native-image-picker';
import { getApiErrorMessage } from '../config/axios';
import {
  createReportRequest,
  getAllReportsRequest,
  getNearbyReportsRequest,
  upvoteReportRequest,
  toggleObservationRequest,
  removeUpvoteRequest,
  uploadReportImageRequest,
  getReportByIdRequest,
  getCommentsRequest,
  createCommentRequest,
  deleteCommentRequest,
  searchReportsRequest,
  updateReportRequest,
  deleteReportRequest,
  updateReportStatusModeratorRequest,
  updateReportPriorityModeratorRequest,
} from '../api/reports';
import type { CreateReportPayload, Report } from '../types/report';
import type { Comment } from '../types/comment';

export class ReportServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ReportServiceError';
  }
}

export class ReportImageUploadError extends Error {
  readonly code?: string;
  readonly isUnavailable: boolean;

  constructor(
    message: string,
    options: { code?: string; isUnavailable?: boolean } = {},
  ) {
    super(message);
    this.name = 'ReportImageUploadError';
    this.code = options.code;
    this.isUnavailable = Boolean(options.isUnavailable);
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

    return getApiErrorMessage(error, fallback);
  }

  return getApiErrorMessage(error, fallback);
}

const MIME_TYPE_BY_EXTENSION: Record<string, string> = {
  jpeg: 'image/jpeg',
  jpg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
};

const NORMALIZED_MIME_ALIASES: Record<string, string> = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
};

const FILE_EXTENSION_BY_MIME_TYPE: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function resolveAssetMimeType(asset: Asset): string | undefined {
  const rawType = asset.type?.split(';')[0]?.trim().toLowerCase();
  if (rawType) {
    const normalized = NORMALIZED_MIME_ALIASES[rawType] ?? rawType;
    if (FILE_EXTENSION_BY_MIME_TYPE[normalized]) {
      return normalized;
    }
  }

  const extension = asset.fileName?.split('.').pop()?.trim().toLowerCase();
  return extension ? MIME_TYPE_BY_EXTENSION[extension] : undefined;
}

export async function uploadReportImage(asset: Asset): Promise<string> {
  if (!asset.uri) {
    throw new ReportImageUploadError(
      'The selected photo could not be accessed. Please select it again.',
    );
  }

  const mimeType = resolveAssetMimeType(asset);
  const fileExtension = mimeType
    ? FILE_EXTENSION_BY_MIME_TYPE[mimeType]
    : undefined;

  if (!mimeType || !fileExtension) {
    throw new ReportImageUploadError(
      'Choose a JPEG, PNG, or WebP image.',
    );
  }

  const formData = new FormData();
  formData.append('image', {
    uri: asset.uri,
    name: asset.fileName || `report-photo.${fileExtension}`,
    type: mimeType,
  });

  try {
    const response = await uploadReportImageRequest(formData);

    if (!response.success) {
      throw new ReportImageUploadError(response.message);
    }

    if (
      typeof response.data.url !== 'string' ||
      !/^https?:\/\//i.test(response.data.url.trim())
    ) {
      throw new ReportImageUploadError(
        'The server returned an invalid image URL. Please try again.',
      );
    }

    return response.data.url.trim();
  } catch (error) {
    if (error instanceof ReportImageUploadError) {
      throw error;
    }
    const status = axios.isAxiosError(error) ? error.response?.status : undefined;
    const errData = axios.isAxiosError(error)
      ? (error.response?.data as { code?: string; message?: string } | undefined)
      : undefined;
    const isUnavailable =
      status === 503 || errData?.code === 'IMAGE_UPLOAD_UNCONFIGURED';
    throw new ReportImageUploadError(
      extractErrorMessage(
        error,
        'Unable to upload this photo. Please try again.',
      ),
      {
        code: errData?.code,
        isUnavailable,
      },
    );
  }
}

export async function submitReport(
  payload: CreateReportPayload,
): Promise<Report> {
  try {
    const response = await createReportRequest(payload);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.report;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(
        error,
        'Unable to submit your report. Please try again.',
      ),
    );
  }
}

export async function fetchTrendingReports(): Promise<Report[]> {
  try {
    const response = await getAllReportsRequest({
      sort: 'most-upvoted',
      limit: 5,
    });

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.reports;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(
        error,
        'Unable to load trending reports. Please try again.',
      ),
    );
  }
}

export async function fetchRecentReports(): Promise<Report[]> {
  try {
    const response = await getAllReportsRequest({
      sort: 'latest',
      limit: 5,
    });

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.reports;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(
        error,
        'Unable to load recent reports. Please try again.',
      ),
    );
  }
}

export async function fetchNearbyReports(
  longitude: number,
  latitude: number,
  distanceMeters: number,
): Promise<Report[]> {
  if (
    !Number.isFinite(longitude) ||
    !Number.isFinite(latitude) ||
    longitude < -180 ||
    longitude > 180 ||
    latitude < -90 ||
    latitude > 90
  ) {
    throw new ReportServiceError('Valid GPS coordinates are required.');
  }

  try {
    const response = await getNearbyReportsRequest({
      lng: longitude,
      lat: latitude,
      distance: distanceMeters,
    });

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.reports;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }

    throw new ReportServiceError(
      extractErrorMessage(
        error,
        'Unable to load nearby reports. Please try again.',
      ),
    );
  }
}

export async function addUpvote(reportId: string): Promise<number> {
  try {
    const response = await upvoteReportRequest(reportId);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.upvotes;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to upvote this report.'),
    );
  }
}

export async function removeUpvote(reportId: string): Promise<number> {
  try {
    const response = await removeUpvoteRequest(reportId);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.upvotes;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to remove your upvote.'),
    );
  }
}

export async function fetchReportById(reportId: string): Promise<Report> {
  try {
    const response = await getReportByIdRequest(reportId);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.report;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to load report details.'),
    );
  }
}

export async function fetchComments(reportId: string): Promise<Comment[]> {
  try {
    const response = await getCommentsRequest(reportId);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to load comments.'),
    );
  }
}

export async function postComment(
  reportId: string,
  content: string,
): Promise<Comment> {
  try {
    const response = await createCommentRequest(reportId, content);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to post comment.'),
    );
  }
}
export async function updateReportCreator(reportId: string, payload: Partial<Report>): Promise<Report> {
  try {
    const res = await updateReportRequest(reportId, payload);
    if (res.success && 'data' in res) return res.data.report;
    throw new ReportServiceError(res.message);
  } catch (error) {
    if (error instanceof ReportServiceError) throw error;
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to update report.'),
    );
  }
}

export async function deleteReport(reportId: string): Promise<void> {
  try {
    const res = await deleteReportRequest(reportId);
    if (!res.success) {
      throw new ReportServiceError(res.message);
    }
  } catch (error) {
    if (error instanceof ReportServiceError) throw error;
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to delete report.'),
    );
  }
}

export async function updateReportStatusMod(reportId: string, status: import('../types/report').ReportStatus): Promise<Report> {
  try {
    const res = await updateReportStatusModeratorRequest(reportId, status);
    if (res.success && 'data' in res) return res.data.report;
    throw new ReportServiceError(res.message);
  } catch (error) {
    if (error instanceof ReportServiceError) throw error;
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to update report status.'),
    );
  }
}

export async function updateReportPriorityMod(reportId: string, priority: import('../types/report').ReportSeverity): Promise<Report> {
  try {
    const res = await updateReportPriorityModeratorRequest(reportId, priority);
    if (res.success && 'data' in res) return res.data.report;
    throw new ReportServiceError(res.message);
  } catch (error) {
    if (error instanceof ReportServiceError) throw error;
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to update report priority.'),
    );
  }
}

export async function toggleObservation(reportId: string): Promise<number> {
  try {
    const response = await toggleObservationRequest(reportId);

    if (!response.success) {
      throw new ReportServiceError(response.message);
    }

    return response.data.personallyObserved;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError('An unexpected error occurred while toggling observation.');
  }
}

export async function searchReports(query: string): Promise<Report[]> {
  try {
    const trimmed = query.trim();
    if (!trimmed) {
      return [];
    }
    const response = await searchReportsRequest(trimmed);
    if (!response.success) {
      throw new ReportServiceError(response.message);
    }
    return response.data.reports;
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to search reports. Please try again.'),
    );
  }
}

export async function deleteReportComment(commentId: string): Promise<void> {
  try {
    const response = await deleteCommentRequest(commentId);
    if (!response.success) {
      throw new ReportServiceError(response.message);
    }
  } catch (error) {
    if (error instanceof ReportServiceError) {
      throw error;
    }
    throw new ReportServiceError(
      extractErrorMessage(error, 'Unable to delete comment. Please try again.'),
    );
  }
}
