import multer from "multer";
import type { Request, Response, NextFunction } from "express";

const storage = multer.memoryStorage();

const MIME_TYPE_ALIASES: Record<string, string> = {
  "image/jpg": "image/jpeg",
  "image/pjpeg": "image/jpeg",
  "image/x-png": "image/png",
};

const ALLOWED_UPLOAD_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/octet-stream",
]);

export function normalizeUploadMimeType(rawMimeType: string | undefined): string {
  const base = rawMimeType?.split(";")[0]?.trim().toLowerCase() ?? "";
  return MIME_TYPE_ALIASES[base] ?? base;
}

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024,
    files: 1,
    fields: 10,
  },
  fileFilter: (_req, file, callback) => {
    const normalized = normalizeUploadMimeType(file.mimetype);
    if (ALLOWED_UPLOAD_MIME_TYPES.has(normalized)) {
      callback(null, true);
      return;
    }

    callback(new UnsupportedReportImageTypeError());
  },
});

export class UnsupportedReportImageTypeError extends Error {
  constructor() {
    super("Only JPEG, PNG, and WebP images are supported.");
    this.name = "UnsupportedReportImageTypeError";
  }
}

export function uploadReportImage(
  req: Request,
  res: Response,
  next: NextFunction,
): void {
  upload.single("image")(req, res, (error?: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof UnsupportedReportImageTypeError) {
      res.status(415).json({
        success: false,
        message: error.message,
      });
      return;
    }

    if (error instanceof multer.MulterError) {
      const isTooLarge = error.code === "LIMIT_FILE_SIZE";
      res.status(isTooLarge ? 413 : 400).json({
        success: false,
        message: isTooLarge
          ? "Image must be 5 MB or smaller."
          : "Exactly one image file is allowed.",
      });
      return;
    }

    next(error);
  });
}