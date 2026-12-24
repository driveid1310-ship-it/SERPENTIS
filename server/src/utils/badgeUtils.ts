import User from '../models/User.js';
import Notification from '../models/Notification.js';

export interface BadgeMetrics {
  totalReports: number;
  resolvedReports: number;
  reputationPoints: number;
  trustScore?: number | undefined;
}

export interface BadgeDefinition {
  id: string;
  name: string;
  icon: string;
  description: string;
  requirement: string;
  isEarned: (metrics: BadgeMetrics) => boolean;
}

export interface EvaluatedBadge {
  id: string;
  name: string;
  icon: string;
  description: string;
  requirement: string;
  earned: boolean;
}

/**
 * Single canonical badge catalogue shared across persistence (`updateUserBadges`),
 * API responses (`getMyBadges`), notifications, and mobile rendering (`BadgesScreen`).
 */
export const BADGE_DEFINITIONS: readonly BadgeDefinition[] = [
  {
    id: 'new-contributor',
    name: 'New Contributor',
    icon: '🏅',
    description: 'Submitted your first verified civic or environmental report',
    requirement: 'Submit at least 1 report',
    isEarned: (m) => m.totalReports >= 1,
  },
  {
    id: 'active-reporter',
    name: 'Active Reporter',
    icon: '⭐',
    description: 'Consistently reporting neighbourhood civic and climate issues',
    requirement: 'Submit 10+ reports',
    isEarned: (m) => m.totalReports >= 10,
  },
  {
    id: 'city-guardian',
    name: 'City Guardian',
    icon: '🛡️',
    description: 'Your reports are driving verified civic resolution',
    requirement: 'Have 10+ resolved reports',
    isEarned: (m) => m.resolvedReports >= 10,
  },
  {
    id: 'community-champion',
    name: 'Community Champion',
    icon: '🏆',
    description: 'Top-reputation contributor strengthening local resilience',
    requirement: 'Reach 100+ reputation points',
    isEarned: (m) => m.reputationPoints >= 100,
  },
] as const;

export function buildUserBadgeList(
  metrics: BadgeMetrics,
  persistedBadges: readonly string[] = [],
): {
  badges: EvaluatedBadge[];
  earnedNames: string[];
  newlyEarnedNames: string[];
} {
  const persistedSet = new Set(persistedBadges);
  const badges: EvaluatedBadge[] = [];
  const earnedNames: string[] = [];
  const newlyEarnedNames: string[] = [];

  for (const def of BADGE_DEFINITIONS) {
    const meetsCriteria = def.isEarned(metrics);
    const alreadyPersisted = persistedSet.has(def.name);
    const earned = meetsCriteria || alreadyPersisted;

    if (earned) {
      earnedNames.push(def.name);
    }
    if (meetsCriteria && !alreadyPersisted) {
      newlyEarnedNames.push(def.name);
    }

    badges.push({
      id: def.id,
      name: def.name,
      icon: def.icon,
      description: def.description,
      requirement: def.requirement,
      earned,
    });
  }

  // Preserve any custom/historical persisted badges outside the standard tier list
  for (const existing of persistedSet) {
    if (!BADGE_DEFINITIONS.some((d) => d.name === existing)) {
      earnedNames.push(existing);
    }
  }

  return { badges, earnedNames, newlyEarnedNames };
}

export async function updateUserBadges(userId: string) {
  const user = await User.findById(userId);
  if (!user) return [];

  const { earnedNames, newlyEarnedNames } = buildUserBadgeList(
    {
      totalReports: user.totalReports ?? 0,
      resolvedReports: user.resolvedReports ?? 0,
      reputationPoints: user.reputationPoints ?? 0,
      trustScore: user.trustScore,
    },
    user.badges ?? [],
  );

  if (
    newlyEarnedNames.length > 0 ||
    earnedNames.length !== (user.badges ?? []).length
  ) {
    user.badges = earnedNames;
    await user.save();
  }

  // Create notification only for newly earned badges
  for (const badge of newlyEarnedNames) {
    await Notification.create({
      user: user._id,
      title: 'Badge Unlocked!',
      message: `Congratulations! You earned the "${badge}" badge.`,
      type: 'badge',
      metadata: {
        badgeName: badge,
      },
    });
  }

  return newlyEarnedNames;
}