import { Router } from "express";
import { authMiddleware } from "../middleware/authMiddleware.js";
import {
  getNotifications,
  markNotificationRead,
  markAllNotificationsRead,
  deleteNotification,
  registerDeviceToken,
  unregisterDeviceToken,
  getDevicePushStatus,
} from "../controllers/notificationController.js";

const router = Router();

// ===============================
// Notification & Push Device Routes
// ===============================

router.get("/devices/status", authMiddleware, getDevicePushStatus);
router.post("/devices", authMiddleware, registerDeviceToken);
router.post("/devices/unregister", authMiddleware, unregisterDeviceToken);
router.delete("/devices/:token", authMiddleware, unregisterDeviceToken);

// Get all notifications
router.get("/", authMiddleware, getNotifications);

// Mark all notifications as read (defined before :id)
router.patch("/read-all", authMiddleware, markAllNotificationsRead);

// Mark one notification as read
router.patch("/:id/read", authMiddleware, markNotificationRead);

// Delete notification
router.delete("/:id", authMiddleware, deleteNotification);

export default router;
