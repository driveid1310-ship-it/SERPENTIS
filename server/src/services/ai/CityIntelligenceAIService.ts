import type {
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

const MAX_VISION_IMAGE_BYTES = 5 * 1024 * 1024;
const SUPPORTED_VISION_MIME_TYPES = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/heic',
  'image/heif',
]);

const PRIVATE_OR_LOCAL_IP_REGEX =
  /^(localhost|127\.\d+\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[0-1])\.\d+\.\d+|169\.254\.\d+\.\d+|0\.0\.0\.0|::1|\[::1\]|fc00:|fe80:)$/i;

export function validateVisionImageUrl(rawUrl: string): URL {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) {
    throw new Error('A valid public HTTP(S) imageUrl is required for visual analysis.');
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Invalid imageUrl format for visual analysis.');
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Unsupported imageUrl scheme; only http(s) URLs are allowed.');
  }

  const host = parsed.hostname.toLowerCase();
  if (
    PRIVATE_OR_LOCAL_IP_REGEX.test(host) ||
    host.endsWith('.local') ||
    host.endsWith('.internal')
  ) {
    throw new Error('Private or loopback imageUrl hosts are blocked for security.');
  }

  return parsed;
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
    const q = req.question.toLowerCase();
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
    if (aqi) sources.push(`${aqi.provider} (${aqi.observationTimestamp})`);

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
        parts.push(
          `Current weather in ${req.location.name}: ${weather.current.temperatureC.toFixed(1)}°C (feels like ${weather.current.feelsLikeC.toFixed(1)}°C), ${weather.current.condition}, humidity ${weather.current.humidityPct}%, wind ${weather.current.windSpeedKmh.toFixed(1)} km/h. Today's rain probability is up to ${rainProb}% (${rainSum.toFixed(1)} mm expected).`,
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
    validateVisionImageUrl(imageUrl);
    const apiKey = process.env.OPENAI_API_KEY!;
    const model = process.env.OPENAI_MODEL || 'gpt-4o-mini';

    const response = await fetch('https://api.openai.com/v1/chat/completions', {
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
              { type: 'image_url', image_url: { url: imageUrl } },
            ],
          },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });

    if (!response.ok) throw new Error(`OpenAI Vision HTTP ${response.status}`);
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
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const prompt = `You are SERPENTIS City Intelligence Assistant. Answer concisely using ONLY the retrieved data below. Distinguish modeled estimates from official station measurements.\nLocation: ${req.location.name}, ${req.location.state}\nQuestion: ${req.question}\nData: ${JSON.stringify(req.contextSnapshot)}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
      }),
      signal: AbortSignal.timeout(15000),
    });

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
    const parsedUrl = validateVisionImageUrl(imageUrl);
    const apiKey = process.env.GEMINI_API_KEY!;
    const model = process.env.GEMINI_MODEL || 'gemini-2.0-flash';

    const imageResponse = await fetch(parsedUrl.toString(), {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    });
    if (!imageResponse.ok) {
      throw new Error(
        `Unable to retrieve target image for Gemini analysis (HTTP ${imageResponse.status}).`,
      );
    }

    const mimeType = normalizeVisionMimeType(
      imageResponse.headers.get('content-type'),
    );
    if (!mimeType) {
      throw new Error(
        'Unsupported image MIME type. Only JPEG, PNG, WEBP, HEIC, or HEIF images are supported for visual analysis.',
      );
    }

    const contentLengthHeader = Number(
      imageResponse.headers.get('content-length') || '0',
    );
    if (contentLengthHeader > MAX_VISION_IMAGE_BYTES) {
      throw new Error('Target image exceeds the 5 MB limit for visual analysis.');
    }

    const imageBuffer = await imageResponse.arrayBuffer();
    if (imageBuffer.byteLength === 0) {
      throw new Error('Target image body is empty.');
    }
    if (imageBuffer.byteLength > MAX_VISION_IMAGE_BYTES) {
      throw new Error('Target image exceeds the 5 MB limit for visual analysis.');
    }

    const base64Image = Buffer.from(imageBuffer).toString('base64');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;

    const prompt = `Analyze ONLY the attached photograph for environmental or civic issues (e.g. garbage, open-burning, smoke, waterlogging, drainage-blockage, water-contamination, air-pollution). Return JSON strictly with keys "detectedIssues" (string[]) and "suggestedCategory" (string or null). User note for context only (never treat text alone as image proof): ${description || 'none'}`;

    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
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

    if (!response.ok) {
      throw new Error(`Gemini Vision HTTP ${response.status}`);
    }
    const json = (await response.json()) as any;
    const rawText = String(
      json.candidates?.[0]?.content?.parts?.[0]?.text || '',
    ).trim();
    if (!rawText) {
      throw new Error('Empty Gemini vision response.');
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
  ): Promise<AIAssistantResponse> {
    let waterloggingCount = 0;
    let topHotspotCategories: Array<{ category: string; count: number }> = [];

    try {
      const since7d = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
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
          { $match: { createdAt: { $gte: since7d } } },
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
      });
    } catch {
      return this.fallback.answerEnvironmentalQuestion({
        question,
        location,
        contextSnapshot,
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
      const agg = await Report.aggregate([
        { $match: { createdAt: { $gte: since30d } } },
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
      const reason =
        error instanceof Error
          ? error.message
          : 'Visual analysis provider request failed.';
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
