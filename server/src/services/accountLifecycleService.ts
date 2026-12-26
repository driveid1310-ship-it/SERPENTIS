import bcrypt from 'bcrypt';
import { Types } from 'mongoose';
import User from '../models/User.js';
import Report from '../models/Report.js';
import Comment from '../models/Comment.js';
import Notification from '../models/Notification.js';
import DeviceToken from '../models/DeviceToken.js';
import SOS from '../models/SOS.js';
import EnvironmentalPreference from '../models/EnvironmentalPreference.js';
import PlaceFavorite from '../models/PlaceFavorite.js';
import PlaceReview from '../models/PlaceReview.js';
import Place from '../models/Place.js';
import { Group } from '../models/Group.js';
import { GroupMember } from '../models/GroupMember.js';
import { deleteCloudinaryAssets } from '../config/cloudinary.js';

export async function incrementUserTokenVersion(userId: string): Promise<number | null> {
  const updated = await User.findByIdAndUpdate(
    userId,
    { $inc: { tokenVersion: 1 } },
    { returnDocument: 'after' },
  ).select('tokenVersion');

  return updated ? (updated.tokenVersion ?? 1) : null;
}

export async function changeUserPasswordWithRevocation(
  userId: string,
  currentPassword: string,
  newPassword: string,
) {
  const user = await User.findById(userId);
  if (!user) {
    return { status: 'not_found' as const };
  }

  const matchesCurrent = await bcrypt.compare(currentPassword, user.password);
  if (!matchesCurrent) {
    return { status: 'invalid_current_password' as const };
  }

  const isSameAsCurrent = await bcrypt.compare(newPassword, user.password);
  if (isSameAsCurrent) {
    return { status: 'same_password' as const };
  }

  user.password = newPassword;
  user.tokenVersion = (user.tokenVersion ?? 0) + 1;
  await user.save();

  return {
    status: 'updated' as const,
    user,
    tokenVersion: user.tokenVersion,
  };
}

export async function buildUserDataExport(userId: string) {
  const user = await User.findById(userId).select('-password').lean();
  if (!user) {
    return null;
  }

  const userObjectId = new Types.ObjectId(userId);

  const [reports, comments, notifications, environmentalPreference, groupMemberships] =
    await Promise.all([
      Report.find({ reportedBy: userObjectId })
        .sort({ createdAt: -1 })
        .limit(1000)
        .lean(),
      Comment.find({ user: userObjectId })
        .sort({ createdAt: -1 })
        .limit(1000)
        .lean(),
      Notification.find({ user: userObjectId })
        .sort({ createdAt: -1 })
        .limit(1000)
        .lean(),
      EnvironmentalPreference.findOne({ user: userObjectId }).lean(),
      GroupMember.find({ user: userObjectId })
        .populate('group', 'name category')
        .lean(),
    ]);

  return {
    exportedAt: new Date().toISOString(),
    profile: {
      id: user._id.toString(),
      fullName: user.fullName,
      email: user.email,
      role: user.role,
      phone: user.phone || '',
      badges: user.badges || [],
      trustScore: user.trustScore ?? 0,
      reputationPoints: user.reputationPoints ?? 0,
      totalReports: user.totalReports ?? 0,
      resolvedReports: user.resolvedReports ?? 0,
      profilePicture: user.profilePicture,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    },
    reports,
    comments,
    notifications,
    environmentalPreference: environmentalPreference || null,
    groupMemberships,
  };
}

export async function deleteUserAndAssociatedData(
  userId: string,
  password: string,
): Promise<'not_found' | 'invalid_password' | 'deleted'> {
  const user = await User.findById(userId);
  if (!user) {
    return 'not_found';
  }

  const valid = await bcrypt.compare(password, user.password);
  if (!valid) {
    return 'invalid_password';
  }

  const userObjectId = user._id;

  const userReports = await Report.find({ reportedBy: userObjectId })
    .select('_id images')
    .lean();
  const userReportIds = userReports.map((r) => r._id);
  const allReportImages = userReports.flatMap((r) =>
    Array.isArray(r.images) ? r.images : [],
  );

  // Clean up Cloudinary uploads best-effort
  await deleteCloudinaryAssets(allReportImages);

  // Decrement group counts before removing memberships
  const memberships = await GroupMember.find({ user: userObjectId })
    .select('group')
    .lean();
  const groupIds = memberships.map((m) => m.group);

  // Recompute affected place averages after deleting user's reviews
  const userReviews = await PlaceReview.find({ user: userObjectId })
    .select('place')
    .lean();
  const affectedPlaceIds = Array.from(
    new Set(userReviews.map((rev) => rev.place.toString())),
  );

  await Promise.all([
    userReportIds.length > 0
      ? Comment.deleteMany({ report: { $in: userReportIds } })
      : Promise.resolve(),
    Comment.deleteMany({ user: userObjectId }),
    Report.deleteMany({ reportedBy: userObjectId }),
    Notification.deleteMany({ user: userObjectId }),
    DeviceToken.deleteMany({ user: userObjectId }),
    SOS.deleteMany({ reportedBy: userObjectId }),
    EnvironmentalPreference.deleteOne({ user: userObjectId }),
    PlaceFavorite.deleteMany({ user: userObjectId }),
    PlaceReview.deleteMany({ user: userObjectId }),
    GroupMember.deleteMany({ user: userObjectId }),
    groupIds.length > 0
      ? Group.updateMany(
          { _id: { $in: groupIds }, memberCount: { $gt: 0 } },
          { $inc: { memberCount: -1 } },
        )
      : Promise.resolve(),
  ]);

  for (const placeId of affectedPlaceIds) {
    const remaining = await PlaceReview.find({ place: placeId })
      .select('rating')
      .lean();
    const averageRating =
      remaining.length === 0
        ? 0
        : remaining.reduce((sum, item) => sum + item.rating, 0) / remaining.length;
    await Place.findByIdAndUpdate(placeId, {
      averageRating,
      totalReviews: remaining.length,
    });
  }

  await user.deleteOne();
  return 'deleted';
}
