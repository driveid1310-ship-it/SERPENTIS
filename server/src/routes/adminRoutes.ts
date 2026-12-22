import { Router } from "express";

import { authMiddleware } from "../middleware/authMiddleware.js";
import { adminMiddleware } from "../middleware/adminMiddleware.js";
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

// Protect all admin routes
router.use(authMiddleware);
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

router.delete(
  "/reports/:id",
  deleteReport,
);

// Protected SMTP live connectivity & auth diagnostics (does not send email)
router.post(
  "/diagnostics/smtp/verify",
  smtpVerifyLimiter,
  verifySmtpDiagnostics,
);

export default router;