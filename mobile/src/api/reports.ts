import axiosInstance, { triggerUnauthorizedHandler } from '../config/axios';
import { API_BASE_URL, ENV_CONFIG_ERROR } from '../config/env';
import { getToken } from '../utils/storage';
import type { ApiResponse } from '../types/api';
import type { CreateReportPayload, Report, ReportStatus, ReportSeverity } from '../types/report';
import type { Comment } from '../types/comment';

const UPLOAD_TIMEOUT_MS = 45000;

export async function createReportRequest(
  payload: CreateReportPayload,
): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.post<ApiResponse<{ report: Report }>>(
    '/reports',
    payload,
  );

  return response.data;
}

/**
 * Uploads a report/profile image using React Native's native fetch() so OkHttp
 * generates the multipart/form-data boundary header reliably on Android.
 * Never sets a manual Content-Type header without a boundary.
 */
export async function uploadReportImageRequest(
  formData: FormData,
): Promise<ApiResponse<{ url: string }>> {
  if (ENV_CONFIG_ERROR) {
    throw new Error(ENV_CONFIG_ERROR);
  }

  const token = await getToken();
  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), UPLOAD_TIMEOUT_MS);

  try {
    const response = await fetch(`${API_BASE_URL}/reports/upload-image`, {
      method: 'POST',
      headers,
      body: formData,
      signal: controller.signal,
    });

    if (response.status === 401) {
      triggerUnauthorizedHandler();
    }

    const rawText = await response.text();
    let parsed: ApiResponse<{ url: string }> | null = null;
    if (rawText) {
      try {
        parsed = JSON.parse(rawText) as ApiResponse<{ url: string }>;
      } catch {
        parsed = null;
      }
    }

    if (!response.ok) {
      const error = new Error(
        parsed && !parsed.success && typeof parsed.message === 'string' && parsed.message.trim()
          ? parsed.message
          : rawText.includes('<!DOCTYPE html')
            ? 'Remote host returned an HTML error page instead of API JSON. Verify backend hosting status.'
            : `Image upload failed (HTTP ${response.status}).`,
      ) as Error & {
        isAxiosError: boolean;
        response: { status: number; data: unknown };
      };
      error.isAxiosError = true;
      error.response = {
        status: response.status,
        data: parsed ?? rawText,
      };
      throw error;
    }

    if (!parsed) {
      throw new Error('Server returned an empty or invalid upload response.');
    }

    return parsed;
  } catch (error) {
    if (error instanceof Error && error.name === 'AbortError') {
      const timeoutError = new Error(
        'Image upload timed out. Check your connection and try again.',
      ) as Error & { code: string; isAxiosError: boolean };
      timeoutError.code = 'ECONNABORTED';
      timeoutError.isAxiosError = true;
      throw timeoutError;
    }
    throw error;
  } finally {
    clearTimeout(timeoutId);
  }
}

export async function getAllReportsRequest(params: {
  sort?: string;
  limit?: number;
}): Promise<ApiResponse<{ reports: Report[] }>> {
  const response = await axiosInstance.get<ApiResponse<{ reports: Report[] }>>(
    '/reports',
    { params },
  );

  return response.data;
}

export async function getNearbyReportsRequest(params: {
  lng: number;
  lat: number;
  distance: number;
}): Promise<ApiResponse<{ reports: Report[] }>> {
  const response = await axiosInstance.get<ApiResponse<{ reports: Report[] }>>(
    '/reports/near',
    { params },
  );

  return response.data;
}

export async function upvoteReportRequest(
  id: string,
): Promise<ApiResponse<{ upvotes: number }>> {
  const response = await axiosInstance.post<ApiResponse<{ upvotes: number }>>(
    `/reports/${id}/upvote`,
  );

  return response.data;
}
export async function toggleObservationRequest(
  id: string,
): Promise<ApiResponse<{ personallyObserved: number }>> {
  const response = await axiosInstance.post<ApiResponse<{ personallyObserved: number }>>(
    `/reports/${id}/observe`,
  );
  return response.data;
}


export async function removeUpvoteRequest(
  id: string,
): Promise<ApiResponse<{ upvotes: number }>> {
  const response = await axiosInstance.delete<
    ApiResponse<{ upvotes: number }>
  >(`/reports/${id}/upvote`);

  return response.data;
}

export async function getReportByIdRequest(
  id: string,
): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.get<ApiResponse<{ report: Report }>>(
    `/reports/${id}`,
  );

  return response.data;
}

export async function getCommentsRequest(
  reportId: string,
): Promise<ApiResponse<Comment[]>> {
  const response = await axiosInstance.get<ApiResponse<Comment[]>>(
    `/comments/${reportId}`,
  );

  return response.data;
}

export async function createCommentRequest(
  reportId: string,
  content: string,
): Promise<ApiResponse<Comment>> {
  const response = await axiosInstance.post<ApiResponse<Comment>>(
    `/comments/${reportId}`,
    { content },
  );

  return response.data;
}

export async function deleteCommentRequest(
  commentId: string,
): Promise<ApiResponse<undefined>> {
  const response = await axiosInstance.delete<ApiResponse<undefined>>(
    `/comments/${commentId}`,
  );

  return response.data;
}

export async function searchReportsRequest(
  query: string,
): Promise<ApiResponse<{ reports: Report[]; count: number }>> {
  const response = await axiosInstance.get<
    ApiResponse<{ reports: Report[]; count: number }>
  >('/reports/search', {
    params: { query },
  });

  return response.data;
}
export type CityStats = { totalReports: number, pending: number, inProgress: number, resolved: number, verified: number, byCategory: {category: string, count: number}[] };
export async function getCityStatsRequest(): Promise<ApiResponse<CityStats>> {
  const response = await axiosInstance.get<ApiResponse<CityStats>>('/reports/stats');
  return response.data;
}
export async function updateReportRequest(reportId: string, payload: Partial<Report>): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.put<ApiResponse<{ report: Report }>>(`/reports/${reportId}`, payload);
  return response.data;
}

export async function updateReportStatusModeratorRequest(reportId: string, status: ReportStatus): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.patch<ApiResponse<{ report: Report }>>(`/reports/${reportId}/status`, { status });
  return response.data;
}

export async function verifyReportModeratorRequest(reportId: string, verified: boolean): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.patch<ApiResponse<{ report: Report }>>(`/reports/${reportId}/verify`, { verified });
  return response.data;
}

export async function updateReportPriorityModeratorRequest(reportId: string, priority: ReportSeverity): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.patch<ApiResponse<{ report: Report }>>(`/reports/${reportId}/priority`, { priority });
  return response.data;
}

export async function updateOfficialFilingRequest(
  reportId: string,
  payload: {
    status?: 'not_filed' | 'filed_by_citizen';
    docketNumber?: string;
    filingDate?: string;
    channelName?: string;
  },
): Promise<ApiResponse<{ report: Report }>> {
  const response = await axiosInstance.patch<ApiResponse<{ report: Report }>>(
    `/reports/${reportId}/official-filing`,
    payload,
  );
  return response.data;
}

export async function deleteReportRequest(
  reportId: string,
): Promise<ApiResponse<undefined>> {
  const response = await axiosInstance.delete<ApiResponse<undefined>>(
    `/reports/${reportId}`,
  );
  return response.data;
}
