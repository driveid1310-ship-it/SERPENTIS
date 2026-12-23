import User from '../models/User.js';

export const TRUST_SCORE_MIN = 0;
export const TRUST_SCORE_MAX = 100;

export function clampTrustScore(rawScore: number | undefined | null): number {
  const num =
    typeof rawScore === 'number' && Number.isFinite(rawScore) ? rawScore : 0;
  return Math.min(TRUST_SCORE_MAX, Math.max(TRUST_SCORE_MIN, Math.round(num)));
}

export interface ScoreMetricsSnapshot {
  trustScore?: number | null | undefined;
  reputationPoints?: number | null | undefined;
  totalReports?: number | null | undefined;
  resolvedReports?: number | null | undefined;
}

export interface ScoreMetricDeltas {
  trustDelta?: number | undefined;
  reputationDelta?: number | undefined;
  totalReportsDelta?: number | undefined;
  resolvedReportsDelta?: number | undefined;
}

/**
 * Applies score/count deltas safely:
 * - Keeps reputationPoints, totalReports, and resolvedReports >= 0
 * - Bounds normal trustScore progression cleanly inside [0, 100]
 * - Preserves pre-existing >100 legacy user scores on non-negative changes without resetting them
 */
export function applyUserScoreDeltas(
  current: ScoreMetricsSnapshot,
  deltas: ScoreMetricDeltas,
): {
  trustScore: number;
  reputationPoints: number;
  totalReports: number;
  resolvedReports: number;
} {
  const curTrust =
    typeof current.trustScore === 'number' && Number.isFinite(current.trustScore)
      ? current.trustScore
      : 0;
  const curRep =
    typeof current.reputationPoints === 'number' &&
    Number.isFinite(current.reputationPoints)
      ? current.reputationPoints
      : 0;
  const curTotal =
    typeof current.totalReports === 'number' &&
    Number.isFinite(current.totalReports)
      ? current.totalReports
      : 0;
  const curResolved =
    typeof current.resolvedReports === 'number' &&
    Number.isFinite(current.resolvedReports)
      ? current.resolvedReports
      : 0;

  const trustDelta = deltas.trustDelta ?? 0;
  let nextTrust = curTrust + trustDelta;
  if (curTrust <= TRUST_SCORE_MAX) {
    nextTrust = Math.min(TRUST_SCORE_MAX, nextTrust);
  } else if (trustDelta > 0) {
    nextTrust = curTrust;
  }
  nextTrust = Math.max(TRUST_SCORE_MIN, Math.round(nextTrust));

  return {
    trustScore: nextTrust,
    reputationPoints: Math.max(
      0,
      Math.round(curRep + (deltas.reputationDelta ?? 0)),
    ),
    totalReports: Math.max(
      0,
      Math.round(curTotal + (deltas.totalReportsDelta ?? 0)),
    ),
    resolvedReports: Math.max(
      0,
      Math.round(curResolved + (deltas.resolvedReportsDelta ?? 0)),
    ),
  };
}

export async function updateUserScoreMetrics(
  userId: string,
  deltas: ScoreMetricDeltas,
) {
  const userDoc = await User.findById(userId).select(
    'trustScore reputationPoints totalReports resolvedReports',
  );
  if (!userDoc) return null;

  const next = applyUserScoreDeltas(userDoc, deltas);
  await User.findByIdAndUpdate(userId, { $set: next });
  return next;
}
