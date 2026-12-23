import type { Request, Response, NextFunction } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";

export interface AuthUserRecord {
  role?: string | undefined;
  tokenVersion?: number | undefined;
}

type AuthUserLookupFn = (userId: string) => Promise<AuthUserRecord | null>;
let authUserLookupForTests: AuthUserLookupFn | null = null;

export function setAuthUserLookupForTests(fn: AuthUserLookupFn | null): void {
  authUserLookupForTests = fn;
}

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error("JWT_SECRET environment variable is not defined.");
  }

  return secret;
}

export interface AuthenticatedRequest extends Request {
  userId?: string;
  userRole?: string;
  tokenVersion?: number;
}

interface DecodedToken extends JwtPayload {
  userId: string;
  tokenVersion?: number;
}

function extractToken(req: Request): string | null {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    return token ? token.trim() : null;
  }

  return null;
}

export async function authMiddleware(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const token = extractToken(req);

    if (!token) {
      res.status(401).json({
        success: false,
        message: "Authentication token is missing.",
      });
      return;
    }

    const decoded = jwt.verify(token, getJwtSecret()) as DecodedToken;

    if (!decoded || typeof decoded.userId !== "string") {
      res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
      return;
    }

    const shouldVerifySession =
      authUserLookupForTests !== null || mongoose.connection.readyState === 1;
    if (shouldVerifySession) {
      const user = authUserLookupForTests
        ? await authUserLookupForTests(decoded.userId)
        : await User.findById(decoded.userId)
            .select("tokenVersion role")
            .lean();

      if (!user) {
        res.status(401).json({
          success: false,
          message: "Session invalid or user no longer exists.",
        });
        return;
      }

      const currentVersion = user.tokenVersion ?? 0;
      const presentedVersion =
        typeof decoded.tokenVersion === "number" ? decoded.tokenVersion : 0;

      if (presentedVersion !== currentVersion) {
        res.status(401).json({
          success: false,
          message: "Session has been revoked. Please log in again.",
        });
        return;
      }

      if (typeof user.role === "string") {
        req.userRole = user.role;
      }
      req.tokenVersion = currentVersion;
    }

    req.userId = decoded.userId;

    next();
  } catch (error) {
    if (error instanceof jwt.TokenExpiredError) {
      res.status(401).json({
        success: false,
        message: "Authentication token has expired.",
      });
      return;
    }

    if (error instanceof jwt.JsonWebTokenError) {
      res.status(401).json({
        success: false,
        message: "Invalid authentication token.",
      });
      return;
    }

    res.status(500).json({
      success: false,
      message: "Authentication verification failed.",
    });
  }
}