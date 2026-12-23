import { Router } from 'express';
import {
  register,
  login,
  logout,
  getCurrentUser,
  updateCurrentUser,
  changePassword,
  exportMyData,
  deleteMyAccount,
  requestPasswordReset,
  verifyResetOtp,
  resetPassword,
} from '../controllers/authController.js';
import { authMiddleware } from '../middleware/authMiddleware.js';
import { createRateLimiter } from '../middleware/rateLimitMiddleware.js';

const router = Router();

const authCredentialLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 15,
  keyPrefix: 'auth-credentials',
  message: 'Too many authentication attempts. Please wait 15 minutes before trying again.',
});

const passwordResetFlowLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  maxRequests: 10,
  keyPrefix: 'auth-password-reset',
  message: 'Too many password reset requests. Please wait before trying again.',
});

router.post('/register', authCredentialLimiter, register);
router.post('/login', authCredentialLimiter, login);
router.post('/logout', authMiddleware, logout);
router.post('/request-password-reset', passwordResetFlowLimiter, requestPasswordReset);
router.post('/verify-reset-otp', passwordResetFlowLimiter, verifyResetOtp);
router.post('/reset-password', passwordResetFlowLimiter, resetPassword);
router.get('/me', authMiddleware, getCurrentUser);
router.patch('/me', authMiddleware, updateCurrentUser);
router.post('/change-password', authMiddleware, changePassword);
router.get('/me/export', authMiddleware, exportMyData);
router.delete('/me', authMiddleware, deleteMyAccount);

export default router;