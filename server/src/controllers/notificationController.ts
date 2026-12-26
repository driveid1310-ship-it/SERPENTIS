import type { Response, NextFunction } from "express";
import { Types, isValidObjectId } from "mongoose";
import Notification from "../models/Notification.js";
import DeviceToken, { type DevicePlatform } from "../models/DeviceToken.js";
import type { AuthenticatedRequest } from "../middleware/authMiddleware.js";
import { fcmPushService } from "../services/push/FcmPushService.js";
import { buildPaginationMeta, parsePagination } from "../utils/pagination.js";

// ===============================
// Get User Notifications
// ===============================
export async function getNotifications(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
      return;
    }

    const userId = new Types.ObjectId(req.userId);
    const { page, limit, skip } = parsePagination(
      req.query as Record<string, unknown>,
      { defaultLimit: 30, maxLimit: 100 },
    );

    const total = await Notification.countDocuments({ user: userId });
    const notifications = await Notification.find({
      user: userId,
    })
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    res.status(200).json({
      success: true,
      data: {
        notifications,
        pagination: buildPaginationMeta(page, limit, total),
      },
    });
  } catch (error) {
    next(error);
  }
}

// ===============================
// Mark One Notification Read
// ===============================
export async function markNotificationRead(
  req: AuthenticatedRequest & { params: { id: string } },
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
      return;
    }

    const { id } = req.params;

    if (!isValidObjectId(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
      return;
    }

    const userId = new Types.ObjectId(req.userId);

    const notification = await Notification.findOneAndUpdate(
      {
        _id: id,
        user: userId,
      },
      {
        isRead: true,
      },
      {
        returnDocument: 'after',
      },
    );

    if (!notification) {
      res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Notification marked as read.",
      data: {
        notification,
      },
    });
  } catch (error) {
    next(error);
  }
}

// ===============================
// Mark All Notifications Read
// ===============================
export async function markAllNotificationsRead(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
      return;
    }

    const userId = new Types.ObjectId(req.userId);

    await Notification.updateMany(
      {
        user: userId,
        isRead: false,
      },
      {
        isRead: true,
      },
    );

    res.status(200).json({
      success: true,
      message: "All notifications marked as read.",
    });
  } catch (error) {
    next(error);
  }
}

// ===============================
// Delete Notification
// ===============================
export async function deleteNotification(
  req: AuthenticatedRequest & { params: { id: string } },
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({
        success: false,
        message: "Unauthorized",
      });
      return;
    }

    const { id } = req.params;

    if (!isValidObjectId(id)) {
      res.status(400).json({
        success: false,
        message: "Invalid notification ID.",
      });
      return;
    }

    const userId = new Types.ObjectId(req.userId);

    const notification = await Notification.findOneAndDelete({
      _id: id,
      user: userId,
    });

    if (!notification) {
      res.status(404).json({
        success: false,
        message: "Notification not found.",
      });
      return;
    }

    res.status(200).json({
      success: true,
      message: "Notification deleted successfully.",
    });
  } catch (error) {
    next(error);
  }
}

const VALID_PLATFORMS = new Set<DevicePlatform>(["android", "ios", "web"]);

// ===============================
// Register / Refresh Push Device Token
// ===============================
export async function registerDeviceToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const rawToken = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    if (!rawToken || rawToken.length < 20 || rawToken.length > 512 || /\s/.test(rawToken)) {
      res.status(400).json({
        success: false,
        message: "A valid push registration token (20-512 chars, no whitespace) is required.",
      });
      return;
    }

    const rawPlatform = typeof req.body?.platform === "string" ? req.body.platform.trim().toLowerCase() : "android";
    const platform: DevicePlatform = VALID_PLATFORMS.has(rawPlatform as DevicePlatform)
      ? (rawPlatform as DevicePlatform)
      : "android";
    const appVersion =
      typeof req.body?.appVersion === "string"
        ? req.body.appVersion.trim().slice(0, 32)
        : undefined;
    const deviceName =
      typeof req.body?.deviceName === "string"
        ? req.body.deviceName.trim().slice(0, 80)
        : undefined;

    const record = await DeviceToken.findOneAndUpdate(
      { token: rawToken },
      {
        $set: {
          user: new Types.ObjectId(req.userId),
          platform,
          appVersion,
          deviceName,
          isActive: true,
          lastSeenAt: new Date(),
        },
        $unset: {
          invalidatedAt: 1,
          invalidationReason: 1,
        },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();

    const pushStatus = fcmPushService.getConfigurationStatus();

    res.status(200).json({
      success: true,
      message: "Push device token registered.",
      data: {
        registered: true,
        pushConfigured: pushStatus.configured,
        device: {
          platform: record?.platform ?? platform,
          deviceName: record?.deviceName ?? deviceName,
          tokenSuffix: rawToken.slice(-6),
          isActive: Boolean(record?.isActive ?? true),
        },
      },
    });
  } catch (error) {
    next(error);
  }
}

// ===============================
// Unregister Push Device Token
// ===============================
export async function unregisterDeviceToken(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const tokenFromParam = typeof req.params?.token === "string" ? req.params.token.trim() : "";
    const tokenFromBody = typeof req.body?.token === "string" ? req.body.token.trim() : "";
    const token = tokenFromParam || tokenFromBody;

    if (!token) {
      res.status(400).json({
        success: false,
        message: "Device token is required to unregister.",
      });
      return;
    }

    await DeviceToken.updateOne(
      { token, user: new Types.ObjectId(req.userId) },
      {
        $set: {
          isActive: false,
          invalidatedAt: new Date(),
          invalidationReason: "User logged out or unregistered device.",
        },
      },
    );

    res.status(200).json({
      success: true,
      message: "Push device token unregistered.",
    });
  } catch (error) {
    next(error);
  }
}

// ===============================
// Get Push Device Status (Masked Tokens Only)
// ===============================
export async function getDevicePushStatus(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    if (!req.userId) {
      res.status(401).json({ success: false, message: "Unauthorized" });
      return;
    }

    const activeDevices = await DeviceToken.find({
      user: new Types.ObjectId(req.userId),
      isActive: true,
    })
      .select("platform deviceName lastSeenAt token")
      .sort({ lastSeenAt: -1 })
      .limit(20)
      .lean();

    res.status(200).json({
      success: true,
      data: {
        push: fcmPushService.getConfigurationStatus(),
        activeDeviceCount: activeDevices.length,
        devices: activeDevices.map((d) => ({
          platform: d.platform,
          deviceName: d.deviceName ?? null,
          lastSeenAt: d.lastSeenAt,
          tokenSuffix: d.token.slice(-6),
        })),
      },
    });
  } catch (error) {
    next(error);
  }
}