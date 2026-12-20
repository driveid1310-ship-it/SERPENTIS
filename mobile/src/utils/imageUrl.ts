export interface NormalizeImageUriOptions {
  allowLocal?: boolean;
}

/**
 * Normalizes and validates image URIs for React Native <Image> rendering.
 * Upgrades insecure http://res.cloudinary.com/ URLs to https:// so Android
 * Release builds (usesCleartextTraffic="false") load Cloudinary photos safely.
 */
export function normalizeImageUri(
  rawUri: unknown,
  options: NormalizeImageUriOptions = {},
): string | null {
  if (typeof rawUri !== 'string') {
    return null;
  }

  const trimmed = rawUri.trim();
  if (!trimmed) {
    return null;
  }

  if (options.allowLocal) {
    if (
      /^file:\/\//i.test(trimmed) ||
      /^content:\/\//i.test(trimmed) ||
      /^data:image\/[a-z0-9.+-]+;base64,/i.test(trimmed)
    ) {
      return trimmed;
    }
  }

  if (/^http:\/\/res\.cloudinary\.com\//i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }

  if (/^https?:\/\//i.test(trimmed)) {
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      return null;
    }
  }

  return null;
}
