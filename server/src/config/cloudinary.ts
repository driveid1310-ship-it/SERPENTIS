import { v2 as cloudinary } from "cloudinary";

const CLOUDINARY_PLACEHOLDER_PATTERN = /^(?:<.*>|your_.*|replace_with_.*)$/i;

export class CloudinaryConfigurationError extends Error {
  constructor(
    message = "Image upload is unavailable because Cloudinary storage credentials are not configured.",
  ) {
    super(message);
    this.name = "CloudinaryConfigurationError";
  }
}

export function isCloudinaryPlaceholder(value: string | undefined): boolean {
  if (!value) return true;
  const trimmed = value.trim();
  if (!trimmed) return true;
  return CLOUDINARY_PLACEHOLDER_PATTERN.test(trimmed);
}

export function isCloudinaryConfigured(): boolean {
  return (
    !isCloudinaryPlaceholder(process.env.CLOUDINARY_CLOUD_NAME) &&
    !isCloudinaryPlaceholder(process.env.CLOUDINARY_API_KEY) &&
    !isCloudinaryPlaceholder(process.env.CLOUDINARY_API_SECRET)
  );
}

let configuredKey = "";

export function getCloudinary() {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME?.trim() ?? "";
  const apiKey = process.env.CLOUDINARY_API_KEY?.trim() ?? "";
  const apiSecret = process.env.CLOUDINARY_API_SECRET?.trim() ?? "";

  if (
    !cloudName ||
    !apiKey ||
    !apiSecret ||
    isCloudinaryPlaceholder(cloudName) ||
    isCloudinaryPlaceholder(apiKey) ||
    isCloudinaryPlaceholder(apiSecret)
  ) {
    throw new CloudinaryConfigurationError();
  }

  const nextKey = `${cloudName}:${apiKey}:${apiSecret}`;
  if (configuredKey !== nextKey) {
    cloudinary.config({
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
    });
    configuredKey = nextKey;
  }

  return cloudinary;
}

export function extractCloudinaryPublicId(imageUrl: string): string | null {
  if (!imageUrl || typeof imageUrl !== "string") {
    return null;
  }

  let parsed: URL;
  try {
    parsed = new URL(imageUrl.trim());
  } catch {
    return null;
  }

  if (parsed.hostname !== "res.cloudinary.com" && !parsed.hostname.endsWith(".cloudinary.com")) {
    return null;
  }

  const uploadMarker = "/upload/";
  const markerIndex = parsed.pathname.indexOf(uploadMarker);
  if (markerIndex === -1) {
    return null;
  }

  const afterUpload = parsed.pathname.slice(markerIndex + uploadMarker.length);
  const rawSegments = afterUpload.split("/").filter(Boolean);
  if (rawSegments.length === 0) {
    return null;
  }

  // Drop optional transformation prefix segments before version segment (v12345)
  const versionIndex = rawSegments.findIndex((seg) => /^v\d+$/.test(seg));
  const assetSegments =
    versionIndex !== -1 ? rawSegments.slice(versionIndex + 1) : rawSegments;
  if (assetSegments.length === 0) {
    return null;
  }

  const joined = assetSegments.join("/");
  const dotIndex = joined.lastIndexOf(".");
  const withoutExtension = dotIndex > 0 ? joined.slice(0, dotIndex) : joined;
  try {
    return decodeURIComponent(withoutExtension);
  } catch {
    return withoutExtension;
  }
}

export async function deleteCloudinaryAssets(
  imageUrls: readonly string[],
): Promise<{ deleted: number; failed: number }> {
  if (!Array.isArray(imageUrls) || imageUrls.length === 0) {
    return { deleted: 0, failed: 0 };
  }

  if (!isCloudinaryConfigured()) {
    return { deleted: 0, failed: 0 };
  }

  const publicIds = Array.from(
    new Set(
      imageUrls
        .map((url) => extractCloudinaryPublicId(url))
        .filter((id): id is string => Boolean(id)),
    ),
  );

  if (publicIds.length === 0) {
    return { deleted: 0, failed: 0 };
  }

  let client: ReturnType<typeof getCloudinary>;
  try {
    client = getCloudinary();
  } catch {
    return { deleted: 0, failed: 0 };
  }

  const results = await Promise.allSettled(
    publicIds.map((publicId) =>
      client.uploader.destroy(publicId, { resource_type: "image" }),
    ),
  );

  let deleted = 0;
  let failed = 0;
  for (const res of results) {
    if (res.status === "fulfilled") {
      deleted += 1;
    } else {
      failed += 1;
    }
  }

  return { deleted, failed };
}

export default cloudinary;