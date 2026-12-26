import dnsPromises from 'node:dns/promises';
import type { LookupAddress, LookupOptions } from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import type {
  AIAssistantHistoryTurn,
  AIAssistantRequest,
  AIAssistantResponse,
  AIImageAnalysisResult,
  AIProvider,
  AirQualityDataResult,
  LocationContext,
  WeatherDataResult,
} from '../data-providers/types.js';
import type { IEnvironmentalAlert } from '../../models/EnvironmentalAlert.js';
import Report from '../../models/Report.js';
import { buildCityReportFilter } from '../../utils/locationFilter.js';

const MAX_VISION_IMAGE_BYTES = 5 * 1024 * 1024;
const MAX_VISION_REDIRECTS = 3;
const VISION_IMAGE_FETCH_TIMEOUT_MS = 10_000;
const SAFE_GEMINI_MODEL_REGEX = /^[a-z0-9._-]+$/i;
const VISION_REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

const SUPPORTED_VISION_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

export class VisionSafeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VisionSafeError';
  }
}

export interface VisionDnsLookupRecord {
  address: string;
  family: 4 | 6;
}

export interface VisionNetworkHooks {
  dnsLookup?: (hostname: string) => Promise<Array<{ address: string; family: number }>>;
  httpRequest?: typeof http.request;
  httpsRequest?: typeof https.request;
}

let testVisionNetworkHooks: VisionNetworkHooks | null = null;

/**
 * Overrides DNS lookup and low-level HTTP(S) transport for unit tests while
 * preserving all URL, IP, DNS, pinning, redirect, MIME, and size validations.
 */
export function setVisionNetworkHooksForTests(
  hooks: VisionNetworkHooks | null,
): void {
  testVisionNetworkHooks = hooks;
}

function normalizeHostname(rawHostname: string): string {
  const trimmed = rawHostname.trim().toLowerCase();
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  return unbracketed.replace(/\.+$/, '');
}

function parseIPv4ToUint32(raw: string): number | null {
  if (!net.isIPv4(raw)) return null;
  const parts = raw.split('.');
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    const octet = Number(part);
    if (!Number.isInteger(octet) || octet < 0 || octet > 255) return null;
    value = ((value << 8) | octet) >>> 0;
  }
  return value;
}

function parseIPv6ToBigInt(raw: string): bigint | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed || trimmed.includes('%')) return null;
  const unbracketed =
    trimmed.startsWith('[') && trimmed.endsWith(']')
      ? trimmed.slice(1, -1)
      : trimmed;
  if (!net.isIPv6(unbracketed)) return null;

  let normalized = unbracketed;
  const lastColon = normalized.lastIndexOf(':');
  const tail = lastColon >= 0 ? normalized.slice(lastColon + 1) : '';
  if (tail.includes('.')) {
    const ipv4 = parseIPv4ToUint32(tail);
    if (ipv4 === null) return null;
    const high = ((ipv4 >>> 16) & 0xffff).toString(16);
    const low = (ipv4 & 0xffff).toString(16);
    normalized = `${normalized.slice(0, lastColon + 1)}${high}:${low}`;
  }

  const doubleColonParts = normalized.split('::');
  if (doubleColonParts.length > 2) return null;

  const left = doubleColonParts[0] ? doubleColonParts[0].split(':') : [];
  const right =
    doubleColonParts.length === 2 && doubleColonParts[1]
      ? doubleColonParts[1].split(':')
      : [];
  const missing =
    doubleColonParts.length === 2 ? 8 - (left.length + right.length) : 0;
  if (missing < 0) return null;

  const groups =
    doubleColonParts.length === 2
      ? [...left, ...Array<string>(missing).fill('0'), ...right]
      : left;
  if (groups.length !== 8) return null;

  let value = 0n;
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    value = (value << 16n) | BigInt(parseInt(group, 16));
  }
  return value;
}

const BLOCKED_IPV4_CIDRS: ReadonlyArray<readonly [number, number]> = [
  [0x00000000, 8],  // 0.0.0.0/8 (unspecified / this network)
  [0x0a000000, 8],  // 10.0.0.0/8 (RFC 1918 private)
  [0x64400000, 10], // 100.64.0.0/10 (RFC 6598 CGNAT)
  [0x7f000000, 8],  // 127.0.0.0/8 (loopback)
  [0xa9fe0000, 16], // 169.254.0.0/16 (link-local / cloud metadata)
  [0xac100000, 12], // 172.16.0.0/12 (RFC 1918 private)
  [0xc0000000, 24], // 192.0.0.0/24 (IETF protocol assignments)
  [0xc0000200, 24], // 192.0.2.0/24 (TEST-NET-1 documentation)
  [0xc0586300, 24], // 192.88.99.0/24 (deprecated 6to4 relay)
  [0xc0a80000, 16], // 192.168.0.0/16 (RFC 1918 private)
  [0xc6120000, 15], // 198.18.0.0/15 (benchmarking)
  [0xc6336400, 24], // 198.51.100.0/24 (TEST-NET-2 documentation)
  [0xcb007100, 24], // 203.0.113.0/24 (TEST-NET-3 documentation)
  [0xe0000000, 4],  // 224.0.0.0/4 (multicast)
  [0xf0000000, 4],  // 240.0.0.0/4 (reserved + 255.255.255.255 broadcast)
];

const GLOBAL_UNICAST_IPV6_NET = parseIPv6ToBigInt('2000::')!;

const BLOCKED_IPV6_CIDRS: ReadonlyArray<readonly [bigint, number]> = [
  [parseIPv6ToBigInt('::')!, 128],        // unspecified
  [parseIPv6ToBigInt('::1')!, 128],       // loopback
  [parseIPv6ToBigInt('::')!, 96],         // IPv4-compatible IPv6
  [parseIPv6ToBigInt('::ffff:0:0')!, 96], // IPv4-mapped IPv6 (e.g. ::ffff:127.0.0.1)
  [parseIPv6ToBigInt('64:ff9b::')!, 96],  // NAT64
  [parseIPv6ToBigInt('64:ff9b:1::')!, 48],// NAT64 local-use
  [parseIPv6ToBigInt('100::')!, 64],      // discard-only
  [parseIPv6ToBigInt('2001::')!, 32],     // Teredo
  [parseIPv6ToBigInt('2001:2::')!, 48],   // benchmarking
  [parseIPv6ToBigInt('2001:10::')!, 28],  // ORCHID
  [parseIPv6ToBigInt('2001:20::')!, 28],  // ORCHIDv2
  [parseIPv6ToBigInt('2001:db8::')!, 32], // documentation
  [parseIPv6ToBigInt('2002::')!, 16],     // 6to4
  [parseIPv6ToBigInt('fc00::')!, 7],      // unique-local (fc00::/8 & fd00::/8)
  [parseIPv6ToBigInt('fe80::')!, 10],     // link-local
  [parseIPv6ToBigInt('fec0::')!, 10],     // deprecated site-local
  [parseIPv6ToBigInt('ff00::')!, 8],      // multicast
];

function isInIPv4Cidr(ip: number, network: number, prefixLen: number): boolean {
  const shift = 32 - prefixLen;
  return (ip >>> shift) === (network >>> shift);
}

function isInIPv6Cidr(ip: bigint, network: bigint, prefixLen: number): boolean {
  const shift = BigInt(128 - prefixLen);
  return (ip >> shift) === (network >> shift);
}

/**
 * Checks via numeric IPv4/IPv6 CIDR parsing whether an IP address is globally routable.
 */
export function isPublicIpAddress(rawIp: string): boolean {
  const trimmed = (rawIp || '').trim();
  if (!trimmed || trimmed.includes('%')) return false;

  const ipv4 = parseIPv4ToUint32(trimmed);
  if (ipv4 !== null) {
    return !BLOCKED_IPV4_CIDRS.some(([network, prefix]) =>
      isInIPv4Cidr(ipv4, network, prefix),
    );
  }

  const ipv6 = parseIPv6ToBigInt(trimmed);
  if (ipv6 !== null) {
    if (!isInIPv6Cidr(ipv6, GLOBAL_UNICAST_IPV6_NET, 3)) {
      return false;
    }
    return !BLOCKED_IPV6_CIDRS.some(([network, prefix]) =>
      isInIPv6Cidr(ipv6, network, prefix),
    );
  }

  return false;
}

function assertPublicIpAddress(rawIp: string): 4 | 6 {
  const family = net.isIP(rawIp.trim());
  if ((family !== 4 && family !== 6) || !isPublicIpAddress(rawIp)) {
    throw new VisionSafeError(
      'Private or non-public imageUrl hosts are blocked for security.',
    );
  }
  return family;
}

function isBlockedHostname(host: string): boolean {
  return (
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.endsWith('.localdomain') ||
    host.endsWith('.home.arpa')
  );
}

export function validateVisionImageUrl(rawUrl: string): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new VisionSafeError(
      'A valid public HTTP(S) imageUrl is required for visual analysis.',
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new VisionSafeError('Invalid imageUrl format for visual analysis.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new VisionSafeError(
      'Unsupported imageUrl scheme; only http(s) URLs are allowed.',
    );
  }

  if (parsed.username || parsed.password) {
    throw new VisionSafeError(
      'Embedded credentials in imageUrl are not allowed for visual analysis.',
    );
  }

  if (parsed.port === '0') {
    throw new VisionSafeError('Invalid imageUrl port for visual analysis.');
  }

  if (parsed.hostname.includes('%')) {
    throw new VisionSafeError(
      'Private or non-public imageUrl hosts are blocked for security.',
    );
  }

  const host = normalizeHostname(parsed.hostname);
  if (!host || host.includes('[') || host.includes(']')) {
    throw new VisionSafeError('Invalid imageUrl hostname for visual analysis.');
  }

  if (isBlockedHostname(host)) {
    throw new VisionSafeError(
      'Private or non-public imageUrl hosts are blocked for security.',
    );
  }

  if (
    parseIPv4ToUint32(host) !== null ||
    parseIPv6ToBigInt(host) !== null ||
    net.isIP(host) !== 0
  ) {
    assertPublicIpAddress(host);
  }

  return parsed;
}

/**
 * Resolves DNS for a target hostname and fails closed unless every resolved
 * record belongs to a globally routable public IP address.
 */
async function resolveAndVerifyPublicAddress(
  hostname: string,
): Promise<VisionDnsLookupRecord> {
  const cleanHost = normalizeHostname(hostname);
  if (!cleanHost || cleanHost.includes('%') || isBlockedHostname(cleanHost)) {
    throw new VisionSafeError(
      'Private or non-public imageUrl hosts are blocked for security.',
    );
  }

  if (net.isIP(cleanHost) !== 0) {
    const family = assertPublicIpAddress(cleanHost);
    return { address: cleanHost, family };
  }

  let records: Array<{ address: string; family: number }>;
  try {
    records = testVisionNetworkHooks?.dnsLookup
      ? await testVisionNetworkHooks.dnsLookup(cleanHost)
      : await dnsPromises.lookup(cleanHost, { all: true, verbatim: true });
  } catch (error: unknown) {
    if (error instanceof VisionSafeError) throw error;
    throw new VisionSafeError('Unable to resolve target image host.');
  }

  if (!Array.isArray(records) || records.length === 0) {
    throw new VisionSafeError('Unable to resolve target image host.');
  }

  const verified: VisionDnsLookupRecord[] = [];
  for (const record of records) {
    const cleanIp = (record?.address || '').trim();
    const family = assertPublicIpAddress(cleanIp);
    verified.push({ address: cleanIp, family });
  }

  return verified.find((entry) => entry.family === 4) ?? verified[0]!;
}

function fetchSinglePublicVisionHop(
  targetUrl: URL,
  pinned: VisionDnsLookupRecord,
  remainingMs: number,
  deadlineMs: number,
): Promise<
  | { kind: 'redirect'; statusCode: number; location: string | null }
  | { kind: 'image'; imageBuffer: Buffer; mimeType: string }
> {
  const cleanHost = normalizeHostname(targetUrl.hostname);
  const isIpLiteral = net.isIP(cleanHost) !== 0;
  const requestFn =
    targetUrl.protocol === 'https:'
      ? (testVisionNetworkHooks?.httpsRequest ?? https.request)
      : (testVisionNetworkHooks?.httpRequest ?? http.request);

  const pinnedLookup = (
    _hostname: string,
    optionsOrCb:
      | LookupOptions
      | ((
          err: NodeJS.ErrnoException | null,
          address: string | LookupAddress[],
          family?: number,
        ) => void),
    maybeCb?: (
      err: NodeJS.ErrnoException | null,
      address: string | LookupAddress[],
      family?: number,
    ) => void,
  ) => {
    const cb = typeof optionsOrCb === 'function' ? optionsOrCb : maybeCb;
    const opts = typeof optionsOrCb === 'function' ? undefined : optionsOrCb;
    if (!cb) return;
    if (opts && typeof opts === 'object' && opts.all) {
      cb(null, [{ address: pinned.address, family: pinned.family }]);
      return;
    }
    cb(null, pinned.address, pinned.family);
  };

  return new Promise((resolve, reject) => {
    let settled = false;
    const finishResolve = (
      val:
        | { kind: 'redirect'; statusCode: number; location: string | null }
        | { kind: 'image'; imageBuffer: Buffer; mimeType: string },
    ) => {
      if (settled) return;
      settled = true;
      resolve(val);
    };
    const finishReject = (err: unknown) => {
      if (settled) return;
      settled = true;
      reject(
        err instanceof VisionSafeError
          ? err
          : new VisionSafeError('Unable to retrieve target image safely.'),
      );
    };

    const reqOptions: https.RequestOptions & { autoSelectFamily?: boolean } = {
      protocol: targetUrl.protocol,
      hostname: cleanHost,
      port: targetUrl.port ? Number(targetUrl.port) : undefined,
      path: `${targetUrl.pathname}${targetUrl.search}`,
      method: 'GET',
      agent: false,
      autoSelectFamily: false,
      lookup: pinnedLookup as unknown as http.RequestOptions['lookup'],
      headers: {
        Host: targetUrl.host,
        Accept: 'image/*',
      },
      ...(targetUrl.protocol === 'https:' && !isIpLiteral
        ? { servername: cleanHost }
        : {}),
    };

    const req = requestFn(
      reqOptions,
      (res) => {
        if (
          res.socket?.remoteAddress &&
          !isPublicIpAddress(res.socket.remoteAddress)
        ) {
          res.destroy();
          finishReject(
            new VisionSafeError(
              'Private or non-public imageUrl hosts are blocked for security.',
            ),
          );
          return;
        }

        const statusCode = res.statusCode ?? 0;
        if (VISION_REDIRECT_STATUSES.has(statusCode)) {
          const rawLocation = res.headers.location;
          const location = Array.isArray(rawLocation)
            ? (rawLocation[0] ?? null)
            : (rawLocation ?? null);
          res.destroy();
          finishResolve({ kind: 'redirect', statusCode, location });
          return;
        }

        if (statusCode < 200 || statusCode >= 300) {
          res.destroy();
          finishReject(
            new VisionSafeError(
              `Unable to retrieve target image for Gemini analysis (HTTP ${statusCode}).`,
            ),
          );
          return;
        }

        const rawContentType = res.headers['content-type'];
        const contentType = Array.isArray(rawContentType)
          ? (rawContentType[0] ?? null)
          : (rawContentType ?? null);
        const mimeType = normalizeVisionMimeType(contentType);
        if (!mimeType) {
          res.destroy();
          finishReject(
            new VisionSafeError(
              'Unsupported image MIME type. Only JPEG, PNG, WEBP, HEIC, or HEIF images are supported for visual analysis.',
            ),
          );
          return;
        }

        const rawLength = res.headers['content-length'];
        const contentLength = Number(
          Array.isArray(rawLength) ? rawLength[0] : rawLength || '0',
        );
        if (Number.isFinite(contentLength) && contentLength > MAX_VISION_IMAGE_BYTES) {
          res.destroy();
          finishReject(
            new VisionSafeError(
              'Target image exceeds the 5 MB limit for visual analysis.',
            ),
          );
          return;
        }

        const chunks: Buffer[] = [];
        let totalBytes = 0;

        res.on('data', (chunk: Buffer | string) => {
          if (Date.now() > deadlineMs) {
            res.destroy();
            finishReject(new VisionSafeError('Target image request timed out.'));
            return;
          }
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          totalBytes += buf.byteLength;
          if (totalBytes > MAX_VISION_IMAGE_BYTES) {
            res.destroy();
            finishReject(
              new VisionSafeError(
                'Target image exceeds the 5 MB limit for visual analysis.',
              ),
            );
            return;
          }
          chunks.push(buf);
        });

        res.on('end', () => {
          if (settled) return;
          if (totalBytes === 0) {
            finishReject(new VisionSafeError('Target image body is empty.'));
            return;
          }
          finishResolve({
            kind: 'image',
            imageBuffer: Buffer.concat(chunks),
            mimeType,
          });
        });

        res.on('error', (err) => {
          finishReject(err);
        });

        res.once('close', () => {
          finishReject(
            new VisionSafeError('Target image connection closed prematurely.'),
          );
        });
      },
    );

    req.on('socket', (socket) => {
      const verifyPeer = () => {
        if (socket.remoteAddress && !isPublicIpAddress(socket.remoteAddress)) {
          socket.destroy(
            new VisionSafeError(
              'Private or non-public imageUrl hosts are blocked for security.',
            ),
          );
        }
      };
      if (socket.remoteAddress) {
        verifyPeer();
      } else {
        socket.once('connect', verifyPeer);
      }
    });

    req.setTimeout(Math.max(remainingMs, 1), () => {
      req.destroy(new VisionSafeError('Target image request timed out.'));
    });

    req.on('error', (err) => {
      finishReject(err);
    });

    req.end();
  });
}

async function fetchPublicVisionImage(rawUrl: string): Promise<{
  imageBuffer: Buffer;
  mimeType: string;
  finalUrl: URL;
}> {
  let currentUrl = validateVisionImageUrl(rawUrl);
  const deadlineMs = Date.now() + VISION_IMAGE_FETCH_TIMEOUT_MS;

  for (let redirectCount = 0; redirectCount <= MAX_VISION_REDIRECTS; redirectCount++) {
    const remainingMs = deadlineMs - Date.now();
    if (remainingMs <= 0) {
      throw new VisionSafeError('Target image request timed out.');
    }

    currentUrl = validateVisionImageUrl(currentUrl.toString());
    const pinned = await resolveAndVerifyPublicAddress(currentUrl.hostname);
    const hop = await fetchSinglePublicVisionHop(
      currentUrl,
      pinned,
      remainingMs,
      deadlineMs,
    );

    if (hop.kind === 'image') {
      return {
        imageBuffer: hop.imageBuffer,
        mimeType: hop.mimeType,
        finalUrl: currentUrl,
      };
    }

    if (redirectCount >= MAX_VISION_REDIRECTS) {
      throw new VisionSafeError('Image URL exceeded maximum allowed redirects.');
    }

    if (!hop.location) {
      throw new VisionSafeError('Image host returned an incomplete redirect.');
    }

    let nextUrl: URL;
    try {
      nextUrl = new URL(hop.location, currentUrl);
    } catch {
      throw new VisionSafeError('Image host redirected to an invalid URL.');
    }

    currentUrl = validateVisionImageUrl(nextUrl.toString());
  }

  throw new VisionSafeError('Image URL exceeded maximum allowed redirects.');
}

function toSafeVisionErrorMessage(error: unknown): string {
  if (error instanceof VisionSafeError) {
    return error.message;
  }
  return 'Visual analysis provider request failed safely.';
}

function normalizeVisionMimeType(rawContentType: string | null): string | null {
  if (!rawContentType) return null;
  const mime = rawContentType.split(';')[0]?.trim().toLowerCase() ?? '';
  if (!SUPPORTED_VISION_MIME_TYPES.has(mime)) return null;
  return mime === 'image/jpg' ? 'image/jpeg' : mime;
}

function parseStructuredVisionJson(rawText: string): {
  detectedIssues: string[];
  suggestedCategory: string | null;
} {
  const cleaned = rawText
    .trim()
    .replace(/^```json\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(cleaned) as {
      detectedIssues?: unknown;
      suggestedCategory?: unknown;
    };
    const detectedIssues = Array.isArray(parsed.detectedIssues)
      ? parsed.detectedIssues
          .map((item) => String(item).trim())
          .filter(Boolean)
          .slice(0, 6)
      : [];
    const suggestedCategory =
      typeof parsed.suggestedCategory === 'string' && parsed.suggestedCategory.trim()
        ? parsed.suggestedCategory.trim()
        : null;

    if (detectedIssues.length > 0 || suggestedCategory !== null) {
      return { detectedIssues, suggestedCategory };
    }
  } catch {
    // fall through to guarded text summary
  }

  return {
    detectedIssues: rawText.trim() ? [rawText.trim().slice(0, 240)] : [],
    suggestedCategory: null,
  };
}

class DeterministicFallbackAIProvider implements AIProvider {
  public readonly name = 'SERPENTIS Deterministic Intelligence (Non-AI Fallback)';

  isConfigured(): boolean {
    return true;
  }

  async answerEnvironmentalQuestion(
    req: AIAssistantRequest,
  ): Promise<AIAssistantResponse> {
    const rawQ = req.question.toLowerCase();
    const recentUserText = (req.history ?? [])
      .filter((turn) => turn.role === 'user')
      .slice(-2)
      .map((turn) => turn.text.toLowerCase())
      .join(' ');
    const isFollowUp =
      rawQ.includes('what about') ||
      rawQ.includes('tomorrow') ||
      rawQ.includes('later') ||
      rawQ.includes('more') ||
      rawQ.includes('why') ||
      rawQ.includes('how about');
    const q = isFollowUp && recentUserText ? `${rawQ} ${recentUserText}` : rawQ;
    const ctx = req.contextSnapshot as {
      weather?: WeatherDataResult;
      airQuality?: AirQualityDataResult;
      alerts?: IEnvironmentalAlert[];
      nearbyReportsCount?: number;
      waterloggingCount?: number;
      topHotspotCategories?: Array<{ category: string; count: number }>;
    };

    const weather = ctx.weather;
    const aqi = ctx.airQuality;
    const alerts = ctx.alerts ?? [];

    const parts: string[] = [];
    const sources: string[] = [];

    if (weather?.current) sources.push(`${weather.provider} (${weather.observationTimestamp})`);
    if (aqi && aqi.overallAqi !== null) sources.push(`${aqi.provider} (${aqi.observationTimestamp})`);

    if (q.includes('air') || q.includes('aqi') || q.includes('pollut') || q.includes('exercise') || q.includes('outdoor')) {
      if (aqi && aqi.overallAqi !== null) {
        const safeOutdoor = aqi.overallAqi <= 100;
        parts.push(
          `In ${req.location.name}, the ${aqi.isOfficialAqi ? 'official CPCB' : 'modeled indicative'} AQI is ${aqi.overallAqi} (${aqi.aqiCategory}). Dominant pollutant: ${aqi.dominantPollutant?.toUpperCase() ?? 'PM'}. ${safeOutdoor ? 'Conditions are generally suitable for outdoor exercise.' : 'Limit strenuous outdoor exercise and follow AQI precautions.'}`,
        );
        parts.push(aqi.healthAdvisory);
      } else {
        parts.push(
          `Air quality data for ${req.location.name} currently has insufficient pollutant coverage to compute an official AQI.`,
        );
      }
    }

    if (q.includes('rain') || q.includes('umbrella') || q.includes('weather') || q.includes('heat') || q.includes('temp')) {
      if (weather?.current) {
        const rainProb = weather.daily7d?.[0]?.precipitationProbabilityMaxPct ?? 0;
        const rainSum =
          weather.daily7d?.[0]?.precipitationSumMm ?? weather.current.precipitationMm;
        const windText =
          weather.current.windSpeedKmh !== null
            ? `, wind ${weather.current.windSpeedKmh.toFixed(1)} km/h`
            : '';
        const rainText =
          rainSum !== null && rainSum !== undefined
            ? ` (${rainSum.toFixed(1)} mm expected)`
            : '';
        parts.push(
          `Current weather in ${req.location.name}: ${weather.current.temperatureC.toFixed(1)}°C (feels like ${weather.current.feelsLikeC.toFixed(1)}°C), ${weather.current.condition}, humidity ${weather.current.humidityPct}%${windText}. Today's rain probability is up to ${rainProb}%${rainText}.`,
        );
        if (weather.current.temperatureC >= 37 || (weather.current.heatIndexC ?? 0) >= 40) {
          parts.push(
            'Heat precaution: Drink water regularly, wear light cotton clothing, and avoid midday sun between 12 PM and 4 PM.',
          );
        }
      } else {
        parts.push(
          `Live weather telemetry for ${req.location.name} is temporarily unavailable. Check back shortly for temperature and rainfall updates.`,
        );
      }
    }

    if (q.includes('waterlog') || q.includes('flood') || q.includes('drain')) {
      const wl = ctx.waterloggingCount ?? 0;
      parts.push(
        wl > 0
          ? `There are ${wl} recent citizen-reported waterlogging or drainage blockage issue(s) near ${req.location.name}. Check the Smart City Map Waterlogging layer before commuting.`
          : `No active citizen waterlogging reports were found near ${req.location.name} in the recent window.`,
      );
      sources.push('SERPENTIS Citizen Reports');
    }

    if (q.includes('problem') || q.includes('issue') || q.includes('hotspot') || q.includes('major')) {
      const hotspots = ctx.topHotspotCategories ?? [];
      if (hotspots.length > 0) {
        const summary = hotspots
          .slice(0, 3)
          .map((h) => `${h.category} (${h.count})`)
          .join(', ');
        parts.push(`Top reported civic/environmental categories nearby: ${summary}.`);
      } else {
        parts.push(`No high-volume report clusters are currently recorded near ${req.location.name}.`);
      }
      sources.push('SERPENTIS Civic & Environmental Reports');
    }

    if (parts.length === 0) {
      parts.push(
        `Summary for ${req.location.name}: Temperature ${weather?.current ? `${weather.current.temperatureC.toFixed(1)}°C (${weather.current.condition})` : 'N/A'}, AQI ${aqi?.overallAqi ?? 'N/A'} (${aqi?.aqiCategory ?? 'Unavailable'}), Active alerts: ${alerts.length}.`,
      );
      if (alerts.length > 0) {
        parts.push(`Active alert: ${alerts[0]!.title}.`);
      }
    }

    return {
      answer: parts.join('\n\n'),
      provider: this.name,
      isAiGenerated: false,
      disclaimer:
        'Generated deterministically from live retrieved environmental and civic data (no external LLM credentials configured).',
      sources: Array.from(new Set(sources)),
      generatedAt: new Date().toISOString(),
    };
  }

  async analyzeEnvironmentalImage(
    imageUrl: string,
    _description?: string,
  ): Promise<AIImageAnalysisResult> {
    try {
      validateVisionImageUrl(imageUrl);
    } catch (error: unknown) {
      const reason =
        error instanceof Error ? error.message : 'Invalid image URL provided.';
      return {
        detectedIssues: [],
        suggestedCategory: null,
        confidenceNote: reason,
        isVerifiedEvidence: false,
        provider: this.name,
        isAiGenerated: false,
        analysisAvailable: false,
        unavailableReason: reason,
      };
    }

    return {
      detectedIssues: [],
      suggestedCategory: null,
      confidenceNote:
        'Automated visual image recognition is unavailable because no external vision AI credentials (OPENAI_API_KEY / GEMINI_API_KEY) are configured. Moderator review is required; text descriptions are never treated as image analysis.',
      isVerifiedEvidence: false,
      provider: this.name,
      isAiGenerated: false,
      analysisAvailable: false,
      unavailableReason:
        'No multimodal vision AI provider configured (AI_PROVIDER=none or missing key).',
    };
  }
}

class OpenAIProvider implements AIProvider {
  public readonly name = 'OpenAI';

  isConfigured(): boolean {
    return (
      process.env.AI_PROVIDER === 'openai' &&
      Boolean(process.env.OPENAI_API_KEY?.trim())
    );
  }

  async answerEnvironmentalQuestion(
    req: AIAssistantRequest,
  ): Promise<AIAssistantResponse> {
    const apiKey = process.env.OPENAI_API_KEY!;
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

    const systemPrompt =
      'You are SERPENTIS City Intelligence Assistant for Indian smart cities. Answer ONLY using the provided retrieved environmental and civic JSON context. Never fabricate readings. Distinguish modeled estimates from official station data. Keep advice practical and concise.';

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0.2,
        messages: [
          { role: 'system', content: systemPrompt },
          ...(req.history ?? []).slice(-8).map((turn) => ({
            role: turn.role,
            content: turn.text,
          })),
          {
            role: 'user',
            content: `Location: ${req.location.name}, ${req.location.district}, ${req.location.state}\nQuestion: ${req.question}\nRetrieved Data:\n${JSON.stringify(req.contextSnapshot)}`,
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) {
      throw new Error(`OpenAI HTTP ${response.status}`);
    }

    const json = (await response.json()) as any;
    const content = json.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error('Empty OpenAI response.');

    return {
      answer: content,
      provider: `${this.name} (${model})`,
      isAiGenerated: true,
      disclaimer:
        'AI-generated guidance grounded in SERPENTIS retrieved data. Not medical or official regulatory advice.',
      sources: ['OpenAI', 'SERPENTIS Live Environmental Context'],
      generatedAt: new Date().toISOString(),
    };
  }

  async analyzeEnvironmentalImage(
    imageUrl: string,
    description?: string,
  ): Promise<AIImageAnalysisResult> {
    const parsedUrl = validateVisionImageUrl(imageUrl);
    await resolveAndVerifyPublicAddress(parsedUrl.hostname);
    parsedUrl.hash = '';
    const canonicalImageUrl = parsedUrl.toString();

    const apiKey = process.env.OPENAI_API_KEY!;
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

    let response: Response;
    try {
      response = await fetch('https://api.openai.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.1,
          response_format: { type: 'json_object' },
          messages: [
            {
              role: 'user',
              content: [
                {
                  type: 'text',
                  text: `Classify ONLY visually observed environmental issues in the attached photo (garbage, smoke, waterlogging, pollution, drainage) as JSON with keys detectedIssues (string[]) and suggestedCategory (string|null). User note for context only: ${description || 'none'}`,
                },
                { type: 'image_url', image_url: { url: canonicalImageUrl } },
              ],
            },
          ],
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new VisionSafeError('OpenAI visual analysis service request failed.');
    }

    if (!response.ok) {
      throw new VisionSafeError(`OpenAI Vision HTTP ${response.status}`);
    }
    const json = (await response.json()) as any;
    const text = String(json.choices?.[0]?.message?.content || '');
    const parsed = parseStructuredVisionJson(text);

    return {
      detectedIssues: parsed.detectedIssues,
      suggestedCategory: parsed.suggestedCategory,
      confidenceNote:
        'AI visual assessment is assistive only and does not verify or confirm a complaint.',
      isVerifiedEvidence: false,
      provider: `${this.name} (${model})`,
      isAiGenerated: true,
      analysisAvailable: true,
    };
  }
}

class GeminiAIProvider implements AIProvider {
  public readonly name = 'Google Gemini';

  isConfigured(): boolean {
    return (
      process.env.AI_PROVIDER === 'gemini' &&
      Boolean(process.env.GEMINI_API_KEY?.trim())
    );
  }

  async answerEnvironmentalQuestion(
    req: AIAssistantRequest,
  ): Promise<AIAssistantResponse> {
    const apiKey = process.env.GEMINI_API_KEY!;
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    if (!SAFE_GEMINI_MODEL_REGEX.test(model)) {
      throw new VisionSafeError('Invalid Gemini model configuration.');
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const historySection =
      req.history && req.history.length > 0
        ? `\nRecent conversation:\n${req.history
            .slice(-8)
            .map((turn) => `${turn.role === 'user' ? 'User' : 'Assistant'}: ${turn.text}`)
            .join('\n')}`
        : '';

    const prompt = `You are SERPENTIS City Intelligence Assistant. Answer concisely using ONLY the retrieved data below. Distinguish modeled estimates from official station measurements.\nLocation: ${req.location.name}, ${req.location.state}${historySection}\nQuestion: ${req.question}\nData: ${JSON.stringify(req.contextSnapshot)}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new Error('Gemini assistant service request failed.');
    }

    if (!response.ok) throw new Error(`Gemini HTTP ${response.status}`);
    const json = (await response.json()) as any;
    const text = json.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) throw new Error('Empty Gemini response.');

    return {
      answer: text,
      provider: `${this.name} (${model})`,
      isAiGenerated: true,
      disclaimer:
        'AI-generated guidance grounded in SERPENTIS retrieved data. Not medical or official regulatory advice.',
      sources: ['Google Gemini', 'SERPENTIS Live Environmental Context'],
      generatedAt: new Date().toISOString(),
    };
  }

  async analyzeEnvironmentalImage(
    imageUrl: string,
    description?: string,
  ): Promise<AIImageAnalysisResult> {
    const apiKey = process.env.GEMINI_API_KEY!;
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';
    if (!SAFE_GEMINI_MODEL_REGEX.test(model)) {
      throw new VisionSafeError('Invalid Gemini model configuration.');
    }

    const { imageBuffer, mimeType } = await fetchPublicVisionImage(imageUrl);
    const base64Image = imageBuffer.toString('base64');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`;

    const prompt = `Analyze ONLY the attached photograph for environmental or civic issues (e.g. garbage, open-burning, smoke, waterlogging, drainage-blockage, water-contamination, air-pollution). Return JSON strictly with keys "detectedIssues" (string[]) and "suggestedCategory" (string or null). User note for context only (never treat text alone as image proof): ${description || 'none'}`;

    let response: Response;
    try {
      response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                { text: prompt },
                {
                  inline_data: {
                    mime_type: mimeType,
                    data: base64Image,
                  },
                },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.1,
            responseMimeType: 'application/json',
          },
        }),
        signal: AbortSignal.timeout(15000),
      });
    } catch {
      throw new VisionSafeError('Gemini visual analysis service request failed.');
    }

    if (!response.ok) {
      throw new VisionSafeError(`Gemini Vision HTTP ${response.status}`);
    }
    const json = (await response.json()) as any;
    const rawText = String(
      json.candidates?.[0]?.content?.parts?.[0]?.text || '',
    ).trim();
    if (!rawText) {
      throw new VisionSafeError('Empty Gemini vision response.');
    }

    const parsed = parseStructuredVisionJson(rawText);

    return {
      detectedIssues: parsed.detectedIssues,
      suggestedCategory: parsed.suggestedCategory,
      confidenceNote:
        'AI visual assessment is assistive only and does not verify or confirm a complaint.',
      isVerifiedEvidence: false,
      provider: `${this.name} (${model})`,
      isAiGenerated: true,
      analysisAvailable: true,
    };
  }
}

export class CityIntelligenceAIService {
  private readonly openai = new OpenAIProvider();
  private readonly gemini = new GeminiAIProvider();
  private readonly fallback = new DeterministicFallbackAIProvider();

  getActiveProvider(): AIProvider {
    if (this.openai.isConfigured()) return this.openai;
    if (this.gemini.isConfigured()) return this.gemini;
    return this.fallback;
  }

  getProviderStatus() {
    return {
      configuredProvider: process.env.AI_PROVIDER || 'none',
      openaiConfigured: this.openai.isConfigured(),
      geminiConfigured: this.gemini.isConfigured(),
      activeProvider: this.getActiveProvider().name,
    };
  }

  async answerQuestion(
    question: string,
    location: LocationContext,
    weather: WeatherDataResult | null,
    airQuality: AirQualityDataResult,
    alerts: IEnvironmentalAlert[],
    history?: AIAssistantHistoryTurn[],
  ): Promise<AIAssistantResponse> {
    let waterloggingCount = 0;
    let topHotspotCategories: Array<{ category: string; count: number }> = [];

    try {
      const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const cityFilter = buildCityReportFilter(location);
      const [wlCount, hotspotAgg] = await Promise.all([
        Report.countDocuments({
          category: { $in: ['waterlogging', 'drainage-blockage'] },
          createdAt: { $gte: since7d },
          location: {
            $near: {
              $geometry: { type: 'Point', coordinates: [location.longitude, location.latitude] },
              $maxDistance: 15000,
            },
          },
        }),
        Report.aggregate([
          { $match: { ...cityFilter, createdAt: { $gte: since7d } } },
          { $group: { _id: '$category', count: { $sum: 1 } } },
          { $sort: { count: -1 } },
          { $limit: 5 },
        ]),
      ]);
      waterloggingCount = wlCount;
      topHotspotCategories = hotspotAgg.map((h) => ({
        category: String(h._id),
        count: Number(h.count),
      }));
    } catch {
      // ignore if DB unavailable
    }

    const contextSnapshot = {
      weatherAvailable: Boolean(weather),
      weather: weather
        ? {
            provider: weather.provider,
            dataType: weather.dataType,
            observationTimestamp: weather.observationTimestamp,
            current: weather.current,
            todayForecast: weather.daily7d[0] ?? null,
            daily7d: weather.daily7d,
          }
        : null,
      airQuality: {
        provider: airQuality.provider,
        dataType: airQuality.dataType,
        isOfficialAqi: airQuality.isOfficialAqi,
        overallAqi: airQuality.overallAqi,
        aqiCategory: airQuality.aqiCategory,
        dominantPollutant: airQuality.dominantPollutant,
        healthAdvisory: airQuality.healthAdvisory,
        observationTimestamp: airQuality.observationTimestamp,
      },
      alerts: alerts.map((a) => ({ title: a.title, severity: a.severity, category: a.category })),
      waterloggingCount,
      topHotspotCategories,
    };

    const provider = this.getActiveProvider();
    try {
      return await provider.answerEnvironmentalQuestion({
        question,
        location,
        contextSnapshot,
        history,
      });
    } catch {
      return this.fallback.answerEnvironmentalQuestion({
        question,
        location,
        contextSnapshot,
        history,
      });
    }
  }

  async detectPatternsAndSummarize(
    location: LocationContext,
    weather: WeatherDataResult | null,
    airQuality: AirQualityDataResult,
    alerts: IEnvironmentalAlert[],
  ) {
    let recurringHotspots: Array<{ category: string; count: number; unresolved: number }> = [];
    try {
      const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const cityFilter = buildCityReportFilter(location);
      const agg = await Report.aggregate([
        { $match: { ...cityFilter, createdAt: { $gte: since30d } } },
        {
          $group: {
            _id: '$category',
            count: { $sum: 1 },
            unresolved: { $sum: { $cond: [{ $ne: ['$status', 'resolved'] }, 1, 0] } },
          },
        },
        { $match: { count: { $gte: 2 } } },
        { $sort: { count: -1 } },
        { $limit: 6 },
      ]);
      recurringHotspots = agg.map((r) => ({
        category: String(r._id),
        count: Number(r.count),
        unresolved: Number(r.unresolved),
      }));
    } catch {
      recurringHotspots = [];
    }

    const weatherSummary = weather
      ? `Currently ${weather.current.temperatureC.toFixed(1)}°C with ${weather.current.condition.toLowerCase()} and ${weather.current.humidityPct}% humidity.`
      : 'Weather telemetry is currently unavailable.';

    const dailySummary = `${location.name} (${location.district}, ${location.state}): ${weatherSummary} Air quality is ${airQuality.overallAqi !== null ? `${airQuality.overallAqi} (${airQuality.aqiCategory})` : 'unavailable'}. ${alerts.length} active advisory alert(s).`;

    const sources: Array<{ name: string; timestamp: string; dataType: string }> = [];
    if (weather) {
      sources.push({
        name: weather.provider,
        timestamp: weather.observationTimestamp,
        dataType: weather.dataType,
      });
    }
    sources.push({
      name: airQuality.provider,
      timestamp: airQuality.observationTimestamp,
      dataType: airQuality.dataType,
    });

    return {
      location,
      generatedAt: new Date().toISOString(),
      dailySummary,
      patterns: {
        recurringHotspots,
        predictiveStatus: 'experimental-inactive',
        predictiveNote:
          'Experimental forecasting models remain inactive until sufficient multi-week validated local station training data is accumulated.',
      },
      sources,
    };
  }

  async analyzeImage(imageUrl: string, description?: string) {
    const provider = this.getActiveProvider();
    try {
      return await provider.analyzeEnvironmentalImage(imageUrl, description);
    } catch (error: unknown) {
      const reason = toSafeVisionErrorMessage(error);
      return {
        detectedIssues: [],
        suggestedCategory: null,
        confidenceNote: `Visual image analysis failed safely (${reason}). Moderator review is required.`,
        isVerifiedEvidence: false as const,
        provider: provider.name,
        isAiGenerated: false,
        analysisAvailable: false,
        unavailableReason: reason,
      };
    }
  }
}

export const cityIntelligenceAIService = new CityIntelligenceAIService();
