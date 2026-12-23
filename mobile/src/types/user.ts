export interface User {
  id: string;
  fullName: string;
  email: string;
  createdAt: string;
  updatedAt: string;
  trustScore: number;
  reputationPoints?: number;
  totalReports?: number;
  resolvedReports?: number;
  role: 'citizen' | 'moderator' | 'admin';
  profilePicture?: string;
}

export function normalizeTrustScore(rawScore?: number | null): number {
  if (typeof rawScore !== 'number' || !Number.isFinite(rawScore)) {
    return 0;
  }
  return Math.min(100, Math.max(0, Math.round(rawScore)));
}

export interface UpdateCurrentUserPayload {
  fullName?: string;
  profilePicture?: string;
}
