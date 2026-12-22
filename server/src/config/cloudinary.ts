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

export default cloudinary;