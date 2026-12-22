# SERPENTIS — AI-Powered City Intelligence

## 1. Provider-Agnostic Design (`CityIntelligenceAIService`)
Implements the `AIProvider` interface with three adapters:
1. `OpenAIProvider` (`AI_PROVIDER=openai`, `OPENAI_API_KEY`)
2. `GeminiAIProvider` (`AI_PROVIDER=gemini`, `GEMINI_API_KEY`)
3. `DeterministicFallbackAIProvider` (Active whenever external AI credentials are missing or upstream fails)

## 2. Capabilities & Guardrails
- **Natural-Language Assistant (`POST /api/environment/assistant/ask`):** Answers citizen questions about air quality, outdoor exercise, rainfall, heat precautions, waterlogging, and top city issues strictly using live retrieved weather, AQI, alerts, and MongoDB report counts.
- **Image Analysis (`POST /api/environment/assistant/analyze-image`):**
  - Validates public HTTP(S) `imageUrl` against SSRF targets (`localhost`, RFC1918, link-local metadata IPs).
  - `GeminiAIProvider` fetches image bytes (`<= 5 MB`, `image/jpeg|png|webp|heic|heif`) and forwards real base64 `inline_data` payloads to Gemini `generateContent`.
  - `OpenAIProvider` forwards structured `image_url` payloads.
  - `DeterministicFallbackAIProvider` and failed external vision calls explicitly report `analysisAvailable: false` (`detectedIssues: []`, `suggestedCategory: null`) and **never** inspect report descriptions to impersonate image recognition. Always returns `isVerifiedEvidence: false`.
- **Pattern Detection & Briefings (`GET /api/environment/assistant/summary`):** Summarizes daily conditions and 30-day recurring complaint clusters; explicitly marks predictive forecasting as `experimental-inactive` until multi-week validated local station data accumulates.
