import { Router } from "express";

import { authMiddleware } from "../middleware/authMiddleware.js";
import { adminMiddleware } from "../middleware/adminMiddleware.js";
import { authorizeRoles } from "../middleware/roleMiddleware.js";
import { createRateLimiter } from "../middleware/rateLimitMiddleware.js";
import { deletePlace } from "../controllers/placeController.js";

import { deleteService } from "../controllers/publicServiceController.js";
import {
  getDashboard,
  getAllUsers,
  getAllReports,
  deleteReport,
  verifySmtpDiagnostics,
} from "../controllers/adminController.js";

import {
  updateReportStatus,
} from "../controllers/reportController.js";

const router = Router();
const smtpVerifyLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: "admin-smtp-verify",
  message: "Too many SMTP verification requests. Please wait before trying again.",
});

// Authenticate all admin routes first
router.use(authMiddleware);

// Strictly admin-only SMTP live connectivity & auth diagnostics (moderators receive 403)
router.post(
  "/diagnostics/smtp/verify",
  authorizeRoles("admin"),
  smtpVerifyLimiter,
  verifySmtpDiagnostics,
);

// Remaining moderation/admin routes allow admin or moderator roles
router.use(adminMiddleware);
router.delete("/places/:id", deletePlace);

router.delete(
  "/public-services/:id",
  deleteService,
);
// Dashboard
router.get("/dashboard", getDashboard);

// Users
router.get("/users", getAllUsers);

// Reports
router.get("/reports", getAllReports);

router.put(
  "/reports/:id/status",
  updateReportStatus,
);

router.patch(
  "/reports/:id/status",
  updateReportStatus,
);

router.delete(
  "/reports/:id",
  deleteReport,
);

export default router;