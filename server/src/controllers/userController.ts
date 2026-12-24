import type { Request, Response, NextFunction } from 'express';
import User from '../models/User.js';
import type { AuthenticatedRequest } from '../middleware/authMiddleware.js';
import Report from '../models/Report.js';
import Comment from '../models/Comment.js';
import { buildUserBadgeList, updateUserBadges } from '../utils/badgeUtils.js';

export async function getLeaderboard(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const users = await User.find()
      .select('fullName reputationPoints trustScore resolvedReports badges profilePicture')
      .sort({ reputationPoints: -1, trustScore: -1, resolvedReports: -1 })
      .limit(100);

    const leaderboard = users.map((user, index) => ({
      rank: index + 1,
      ...user.toObject(),
    }));

    res.status(200).json({ success: true, data: { leaderboard } });
  } catch (error) {
    next(error);
  }
}

export async function getMyContributions(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.userId;
    if (!userId) {
       res.status(401).json({ success: false, message: 'Unauthorized' });
       return;
    }

    const reports = await Report.find({ reportedBy: userId }).select('category status createdAt').lean();
    const comments = await Comment.find({ user: userId }).populate('report', '_id category').select('content report createdAt').lean();

    const contributions: any[] = [];

    reports.forEach((r) => {
      contributions.push({
        id: r._id,
        reportId: r._id,
        type: 'REPORT',
        title: `Reported ${r.category}`,
        status: r.status,
        date: r.createdAt,
      });
    });

    comments.forEach((c) => {
      const rep = c.report as any;
      const cat = rep?.category || 'a report';
      contributions.push({
        id: c._id,
        reportId: rep?._id || null,
        type: 'COMMENT',
        title: `Commented on ${cat}`,
        date: c.createdAt,
      });
    });

    contributions.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());

    res.status(200).json({ success: true, data: { contributions } });
  } catch (error) {
    next(error);
  }
}

export async function getMyBadges(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const userId = req.userId;
    if (!userId) {
       res.status(401).json({ success: false, message: 'Unauthorized' });
       return;
    }
    const user = await User.findById(userId).select(
      'badges totalReports resolvedReports trustScore reputationPoints',
    );

    if (!user) {
      res.status(404).json({ success: false, message: 'User not found' });
      return;
    }

    // Reconcile any newly satisfied thresholds with persisted badges before returning
    await updateUserBadges(userId);
    const syncedUser = await User.findById(userId).select(
      'badges totalReports resolvedReports trustScore reputationPoints',
    );
    const effective = syncedUser ?? user;

    const { badges } = buildUserBadgeList(
      {
        totalReports: effective.totalReports ?? 0,
        resolvedReports: effective.resolvedReports ?? 0,
        reputationPoints: effective.reputationPoints ?? 0,
        trustScore: effective.trustScore,
      },
      effective.badges ?? [],
    );

    res.status(200).json({ success: true, data: { badges } });
  } catch (error) {
    next(error);
  }
}
