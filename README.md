# SERPENTIS — Smart City & Climate Intelligence Platform

[![SERPENTIS CI](https://github.com/driveid1310-ship-it/SERPENTIS/actions/workflows/ci.yml/badge.svg)](https://github.com/driveid1310-ship-it/SERPENTIS/actions/workflows/ci.yml)
[![Node.js Version](https://img.shields.io/badge/Node.js-%3E%3D22.11.0-brightgreen.svg)](https://nodejs.org/)
[![React Native](https://img.shields.io/badge/React%20Native-0.86.0-61DAFB.svg)](https://reactnative.dev/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9%20%7C%205.8-blue.svg)](https://www.typescriptlang.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-Mongoose%209.7-47A248.svg)](https://www.mongodb.com/)
[![MapLibre](https://img.shields.io/badge/MapLibre-11.4.1-268B99.svg)](https://maplibre.org/)
[![License Indicator](https://img.shields.io/badge/License-Project%20Internal%20%2F%20Unlicensed-lightgrey.svg)](#32-license-information)

SERPENTIS is a full-stack **Smart City & Climate Intelligence Platform** unifying **Citizen Civic Reporting & Grievance Redressal**, **Emergency SOS Dispatch**, **Public Services & Local Heritage Discovery**, and an **Environmental & Climate Intelligence Engine**.

Built for Indian urban contexts with an active pilot zone in **Badlapur, Maharashtra** (Central, East, and West wards), SERPENTIS pairs a 37-screen React Native Android client with an Express 5 + Socket.IO + MongoDB backend, a 10-layer interactive MapLibre GIS map, and an official **Central Pollution Control Board (CPCB) National Air Quality Index (NAQI)** engine that strictly separates official station telemetry from modeled estimates.

---

## At a Glance (Recruiter Summary)

| Pillar | What Is Implemented & Verified |
|---|---|
| **React Native Android App (`mobile/`)** | React Native `0.86.0`, React `19.2.3`, TypeScript `5.8`, React Navigation `7`, `37` screens across Auth/Civic/SOS/Community/Climate, hardware-backed Android Keystore JWT storage (`react-native-keychain`), Kotlin `SerpentisConfigModule` build bridge, and permission/timeout-safe GPS (`useLocation`) |
| **Express Backend & REST API (`server/`)** | Node.js `>=22.11` (ESM), Express `5.2.1`, TypeScript `5.9`, `105` route endpoints across `11` route modules + `GET /health` + `GET /ready`, Socket.IO `4.8` real-time chat & SOS dispatch with JWT + `tokenVersion` revocation & `GroupMember` checks, anti-spoof `TRUST_PROXY` rate limiting |
| **MongoDB Data Layer** | `22` Mongoose schemas with compound `2dsphere` GeoJSON spatial indexes (`Report`, `Place`, `PublicService`, `MonitoringStation`, `EnvironmentalLocation`, `SOS`) and TTL-indexed weather/AQI observation caches |
| **MapLibre GIS Mapping** | `@maplibre/maplibre-react-native` `11.4.1` rendering `10` toggleable GeoJSON/vector layers with marker clustering (`climatePin`, `aqiStations`, `civicReports`, `pollution`, `garbage`, `water`, `waterlogging`, `greenSpaces`, `publicServices`, `heritage`) |
| **Climate & Air-Quality Intelligence** | Official 8-pollutant CPCB NAQI piecewise interpolation (Minimum-Three Pollutant + PM rule, max sub-index, `isOfficialAqi` provenance flag), WeatherAPI.com primary weather + Open-Meteo fallback, Rothfusz Heat Index / Magnus Dew Point / VPD, severity-escalating alerts, multi-turn City Assistant + gated Gemini/OpenAI adapters |
| **Citizen Reporting & Civic Features** | Geotagged issue submission (`18` categories), duplicate detection, upvoting, owner edit/delete, nested comments, public services & heritage reviews/favorites, SOS dialers (`112`/`100`/`101`/`102`/`1091`/`1098`) + GPS-gated dispatch & resolution, community groups & canonical badges/leaderboards |
| **Civic & Environmental Images** | Multer `5 MB` magic-byte & MIME-validated upload, `SafeImage` React Native component with loading/retry states & URI-change error recovery, Cloudinary `https://` CDN streaming, Android `CAMERA` runtime permission prompt, and explicit `HTTP 503` (`IMAGE_UPLOAD_UNCONFIGURED`) guard when unconfigured |
| **Testing & CI (`.github/workflows/ci.yml`)** | Automated GitHub Actions CI (`server`, `mobile`, `repository-hygiene`, `android-release` R8 APK build); `95` passing backend tests (`16` suites across `18` files), `70` passing mobile Jest tests (`12` suites), `0` TS errors, `0` ESLint errors, Maestro E2E smoke flows (`mobile/.maestro/`), and verified local R8 APK & AAB builds |

> **Honest Production & Pre-Launch Status:**
> - **Implemented & Verified:** Phases 1–9 MVP complete across `main`; live Render backend (`https://serpentis-api.onrender.com`) verified `200 OK` on `/health`, `/ready`, and `/api/environment/weather` (`WeatherAPI.com`, `MongoDB Atlas`, `SMTP`, and `Cloudinary` configured); Android R8 `assembleRelease` & `bundleRelease` verified cleanly.
> - **Remaining Owner/Infrastructure Dependencies:** Production Android signing keystore (`keystore.properties` / `SERPENTIS_UPLOAD_*`), Firebase Console credentials (`FIREBASE_*` + `google-services.json`) for live device push delivery, optional official telemetry/AI keys (`DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_*`, `OPENAI_API_KEY`/`GEMINI_API_KEY`), Always-On Render tier + commercial Open-Meteo/WeatherAPI licensing before commercial launch, Redis for multi-instance scaling, and post-MVP roadmap Milestones 15–18.

### Architecture Diagrams & Visual Assets
- **System Architecture Diagram:** See [Section 7 — System Architecture](#7-system-architecture) below (Mermaid flowchart) and supplementary UML diagrams in [documentation/diagrams/DIAGRAM_README.md](documentation/diagrams/DIAGRAM_README.md) (for example, [Component Diagram](documentation/diagrams/08_Component_Diagram.png) and [ER Diagram](documentation/diagrams/05_ER_Diagram.png)).
- **Mobile UI Screenshots Note:** Pre-redesign prototype captures exist under [documentation/screenshots/](documentation/screenshots/) (early Mumbai snapshot); live screenshots of the December 2026 redesigned Badlapur Smart City UI are pending an Android emulator capture session (see [SCREENSHOT_CAPTURE_REPORT.md](documentation/SCREENSHOT_CAPTURE_REPORT.md)).

---

<details>
<summary><strong>Full Technical Table of Contents (Sections 1–33)</strong></summary>

1. [Project Overview](#1-project-overview)
2. [Problem Statement](#2-problem-statement)
3. [Project Objectives](#3-project-objectives)
4. [Actual Implemented Features](#4-actual-implemented-features)
5. [Feature Implementation-Status Table](#5-feature-implementation-status-table)
6. [Technology Stack](#6-technology-stack)
7. [System Architecture](#7-system-architecture)
8. [Mobile Application Architecture](#8-mobile-application-architecture)
9. [Backend Architecture](#9-backend-architecture)
10. [Database Overview](#10-database-overview)
11. [Repository Directory Structure](#11-repository-directory-structure)
12. [Prerequisites](#12-prerequisites)
13. [Complete Windows Installation Instructions](#13-complete-windows-installation-instructions)
14. [Backend Installation and Startup](#14-backend-installation-and-startup)
15. [Mobile Installation and Startup](#15-mobile-installation-and-startup)
16. [MongoDB Setup and Configuration](#16-mongodb-setup-and-configuration)
17. [Environment Variable Configuration](#17-environment-variable-configuration)
18. [Android Emulator Setup](#18-android-emulator-setup)
19. [Physical Android Device Setup](#19-physical-android-device-setup)
20. [API Configuration](#20-api-configuration)
21. [Testing Instructions](#21-testing-instructions)
22. [TypeScript and ESLint Commands](#22-typescript-and-eslint-commands)
23. [Android Debug Build Instructions](#23-android-debug-build-instructions)
24. [Android Release Build Instructions and Signing Limitations](#24-android-release-build-instructions-and-signing-limitations)
25. [Security Considerations](#25-security-considerations)
26. [Environmental Data Accuracy and Limitations](#26-environmental-data-accuracy-and-limitations)
27. [External Service Dependencies](#27-external-service-dependencies)
28. [Current Known Issues](#28-current-known-issues)
29. [Current Development and Deployment Status](#29-current-development-and-deployment-status)
30. [Development Roadmap](#30-development-roadmap)
31. [Contribution Instructions](#31-contribution-instructions)
32. [License Information](#32-license-information)
33. [AI-Assisted Development Disclosure](#33-ai-assisted-development-disclosure)

</details>

---

## 1. Project Overview

SERPENTIS provides citizens and municipal administrations with a synchronized digital pipeline for community problem-solving and environmental awareness:
- **Mobile Client (`mobile/`):** A modern React Native Android application engineered with React 19, TypeScript, gesture navigation, local device encryption, and vector GIS mapping.
- **Backend API (`server/`):** A Node.js and Express RESTful service reinforced with real-time Socket.IO communication, MongoDB geospatial querying, and structured security controls.
- **Scientific Intelligence Engine (`server/src/services/`):** A computational framework implementing CPCB air quality sub-indexing, scientific weather indices (Heat Index, Dew Point, Vapor Pressure Deficit), in-memory request coalescing, and environmental alert clustering.

---

## 2. Problem Statement

Rapid urbanisation across Indian tier-2 and tier-3 municipal corporations has led to severe operational challenges:
1. **Civic Fragmentation:** Citizen complaints regarding potholes, open garbage dumps, broken streetlights, and sewage overflow are often lost across informal channels or disconnected department helplines.
2. **Climate & Health Vulnerability:** Severe seasonal air pollution spikes ($PM_{2.5} / PM_{10}$), extreme heatwaves, and monsoon localized waterlogging directly impact citizen health, yet existing municipal apps fail to provide actionable, real-time environmental context.
3. **Data Misrepresentation:** Many commercial weather tools present numerical model estimates as "official" measurements without validating against regulatory standards, eroding public trust.
4. **Emergency Disconnection:** In crisis scenarios, citizens lack instant access to centralized national emergency services with automated geolocation dispatch.

---

## 3. Project Objectives

- **Unified Civic Grievance Pipeline:** Enable citizens to capture, geotag, upload photos, upvote, and track municipal complaints from submission to resolution.
- **Scientific Environmental Truthfulness:** Implement the official Indian Central Pollution Control Board (CPCB) National Air Quality Index algorithm with strict provenance labeling—explicitly separating official regulatory stations from satellite-modeled approximations.
- **Community Resilience:** Empower local neighborhood groups with real-time chat, civic leaderboards, and participatory environmental monitoring.
- **Emergency Preparedness:** Provide immediate hardware-linked emergency dialers and real-time SOS broadcast capabilities with GPS coordinates.
- **Extensible Urban Scaling:** Architect a hierarchical urban data model beginning with an initial municipal pilot in **Badlapur, Maharashtra**, designed for seamless expansion across the Mumbai Metropolitan Region and Pan-India.

---

## 4. Actual Implemented Features

### Civic Management
- **Issue Submission:** Geotagged civic complaints with multi-category classification (Pothole, Garbage, Water Leakage, Streetlight, Traffic, Pollution, Stray Animals).
- **Camera & Image Upload:** Direct hardware camera and photo library access via `react-native-image-picker`, with streaming to Cloudinary via Multer.
- **Duplicate Detection & Social Verification:** Automatic detection of nearby duplicate grievances and community upvoting to prioritize urgent issues.
- **Discussion Threads:** Nested comments on public reports with author roles.
- **Public Services Directory:** GeoJSON 2dsphere proximity search for hospitals, police stations, fire stations, municipal offices, and transit hubs.
- **Local Heritage Discovery:** Catalog of historical monuments and cultural spots with user reviews, 5-star ratings, and personal favorites.

### Environmental & Climate Intelligence
- **Official CPCB NAQI Engine:** Piecewise linear sub-index interpolation for all 8 criteria pollutants ($PM_{2.5}$, $PM_{10}$, $NO_2$, $SO_2$, $CO$, $O_3$, $NH_3$, $Pb$), strictly applying the CPCB Minimum-Three Pollutant Rule and dominant pollutant logic.
- **Zero-Key Meteorological Data:** Out-of-the-box global weather and atmospheric data powered by Open-Meteo REST APIs.
- **Atmospheric Index Calculations:** Mathematical computation of Heat Index (Rothfusz regression), Dew Point (Magnus-Tetens formula), and Vapor Pressure Deficit (VPD).
- **Automated Alert Clustering:** Automated threshold detection for Heatwaves ($\ge 40^\circ\text{C}$), Severe AQI ($> 300$), Extreme UV ($\ge 11$), and localized waterlogging risk.
- **Interactive MapLibre GIS:** 10 togglable vector/GeoJSON layers (`climatePin`, `aqiStations`, `civicReports`, `pollution`, `garbage`, `water`, `waterlogging`, `greenSpaces`, `publicServices`, and `heritage` markers in `MapScreen.tsx`).
- **City Intelligence Assistant:** Deterministic rule-based environmental QA fallback with optional OpenAI (`gpt-4o-mini`) or Google Gemini (`gemini-2.0-flash`) adapters, plus SSRF/MIME-validated multimodal image analysis (`inline_data` for Gemini, `image_url` for OpenAI; returns explicit unavailable state rather than text-keyword guessing when no vision key is configured).
- **Educational Carbon Footprint Calculator:** Interactive estimator calculating annual $CO_2$ emissions from household energy and weekly transit.

### Security & System Administration
- **Authentication:** JWT (JSON Web Tokens) with 7-day expiration and bcrypt password hashing (10 rounds).
- **Mobile Token Storage:** Secure hardware encryption via Android Keystore (`react-native-keychain`).
- **Cryptographic Password Reset:** HMAC-SHA256 one-time verification tokens with 15-minute expiration windows.
- **Defensive HTTP Middleware:** IP sliding-window rate limiting, strict CORS whitelisting, and defensive security headers (`nosniff`, `DENY`, `no-referrer`).
- **Role-Based Access Control:** Distinct authorization boundaries for Citizens, Moderators, and Administrators.

---

## 5. Feature Implementation-Status Table

All features within the SERPENTIS repository have been audited and classified according to their actual operational status:

| Module / Capability | Implementation Status | Verification Details |
|---|:---:|---|
| **User Registration & Login (JWT/bcrypt)** | `IMPLEMENTED AND VERIFIED` | Verified via automated security and auth test suites |
| **Mobile Keystore Token Persistence** | `IMPLEMENTED AND VERIFIED` | Verified using `react-native-keychain` Android Keystore integration |
| **HMAC OTP Password Reset via SMTP** | `IMPLEMENTED AND VERIFIED` | Cryptographic generation verified; test suite confirms token validation |
| **Civic Grievance Submission & Geotagging** | `IMPLEMENTED AND VERIFIED` | Multi-category forms, `playServices`->`android` GPS fallback, `AppState` resume auto-retry & bounds checks verified |
| **Civic Photo Upload & Image Resilience** | `IMPLEMENTED AND VERIFIED` | Multer MIME/5MB limits, `SafeImage` loading/retry/URI-reset UI, Android `CAMERA` runtime check, `https://` Cloudinary normalization, honest `503` unconfigured guard |
| **Duplicate Issue Detection & Upvoting** | `IMPLEMENTED AND VERIFIED` | Proximity clustering and upvote counters verified in backend routes |
| **Public Service 2dsphere Geo Proximity** | `IMPLEMENTED AND VERIFIED` | MongoDB geospatial queries operational for emergency & civic places |
| **Heritage Monuments, Reviews & Favorites** | `IMPLEMENTED AND VERIFIED` | Full CRUD operational with user reviews and favorite toggles |
| **Emergency SOS Dialers (112, 100, 101, etc.)** | `IMPLEMENTED AND VERIFIED` | Core React Native `Linking.openURL('tel:...')` verified |
| **Emergency SOS Real-time Server Dispatch** | `IMPLEMENTED AND VERIFIED` | Geotagged alert creation and Socket.IO broadcast verified |
| **Community Groups & Real-time Chat** | `IMPLEMENTED AND VERIFIED` | Room joining, message history, and live Socket.IO delivery verified |
| **Gamification, Badges & Leaderboards** | `IMPLEMENTED AND VERIFIED` | Unified canonical badges (`New Contributor`, `Active Reporter`, `City Guardian`, `Community Champion`), karma & leaderboard synced in DB and `BadgesScreen` |
| **CPCB 8-Pollutant NAQI Calculator** | `IMPLEMENTED AND VERIFIED` | Verified unit tests across official CPCB breakpoint interpolation |
| **CPCB Minimum-3 Pollutant Validation Rule** | `IMPLEMENTED AND VERIFIED` | Strict rejection of official AQI when $<3$ pollutants or no PM verified |
| **Modeled vs Official Provenance Tagging** | `IMPLEMENTED AND VERIFIED` | Strict separation (`isOfficialAqi: false` for modeled estimates) enforced |
| **Atmospheric Indices (Heat Index, Dew Point)**| `IMPLEMENTED AND VERIFIED` | Mathematical models verified against standard meteorological benchmarks |
| **Open-Meteo Weather & AQI Adapters** | `IMPLEMENTED AND VERIFIED` | Zero-key external integration verified with live response parsing |
| **In-Memory Environmental Request Cache** | `IMPLEMENTED AND VERIFIED` | Concurrent fetch deduplication and TTL expiration verified |
| **Automated Environmental Alert Clustering** | `IMPLEMENTED AND VERIFIED` | Heatwave, severe AQI, and UV alert generation verified |
| **MapLibre Native Android GIS (10 Layers)** | `IMPLEMENTED AND VERIFIED` | GeoJSON/vector rendering and layer toggling (`climatePin`, `aqiStations`, `civicReports`, etc.) verified |
| **Deterministic AI City Assistant Fallback** | `IMPLEMENTED AND VERIFIED` | Rule-based environmental QA fallback without external keys (`analyze-image` explicitly unavailable without AI key) |
| **Educational Carbon Footprint Calculator** | `IMPLEMENTED AND VERIFIED` | Deterministic emission estimation verified across energy/transit inputs |
| **Badlapur Pilot City Hierarchy & OSM Seeder** | `IMPLEMENTED AND VERIFIED` | Badlapur East/West zones active + dedicated OSM Overpass seeder (`npm run seed:badlapur`) |
| **Android Debug & R8 Release APK / AAB Build** | `IMPLEMENTED AND VERIFIED` | Clean local + Ubuntu GitHub Actions `assembleRelease` (`-PENABLE_PROGUARD=true`) & local `bundleRelease` builds |
| **Live Render Service (`serpentis-api.onrender.com`)** | `IMPLEMENTED AND VERIFIED` | `GET /health`, `GET /ready`, & `/api/environment/weather` (`WeatherAPI.com`, `MongoDB Atlas`, `SMTP`, `Cloudinary`) verified `200 OK`; free-tier sleep-on-idle applies |
| **Offline Map Vector Tile Caching** | `PARTIALLY IMPLEMENTED` | Standard HTTP disk caching enabled; full offline MBTiles download planned (Milestone 16) |
| **Automated Pan-India Municipal Connectors**| `PARTIALLY IMPLEMENTED` | Hierarchical schema & city-scoped intelligence ready; municipal web console & IoT feeds planned (M15/M17) |
| **Firebase Cloud Messaging Push Dispatch** | `PARTIALLY IMPLEMENTED` | Server HTTP v1 RS256 dispatcher (`/api/notifications/devices*`) & Android O+ channels built; requires `FIREBASE_*` & `google-services.json` |
| **CPCB Official data.gov.in Provider** | `BLOCKED BY MISSING CREDENTIALS`| Adapter code complete; requires user `DATA_GOV_IN_API_KEY` |
| **OpenAQ v3 Provider** | `BLOCKED BY MISSING CREDENTIALS`| Adapter code complete; requires user `OPENAQ_API_KEY` |
| **IMD Official Weather Provider** | `BLOCKED BY MISSING CREDENTIALS`| Strict schema parser complete; requires official IMD institutional credentials |
| **OpenAI / Gemini Vision & AI Chat** | `BLOCKED BY MISSING CREDENTIALS`| Adapter code (including Gemini `inline_data` image forwarding) complete; requires API key |
| **Signed Production Release APK / AAB** | `BLOCKED BY MISSING CREDENTIALS`| R8 builds verified unsigned; Play Store requires owner upload `keystore.properties` |

---

## 6. Technology Stack

### Mobile Application
- **Runtime & Framework:** React Native `0.86.0`, React `19.2.3`
- **Language:** TypeScript `5.8.3`
- **Navigation:** React Navigation `7.x` (`@react-navigation/native-stack`, `@react-navigation/bottom-tabs`)
- **GIS & Mapping:** MapLibre Native React Native `11.4.1`
- **Hardware Integration:** `@react-native-community/geolocation` `3.4.0`, `react-native-image-picker` `8.2.1`
- **Security & Storage:** `react-native-keychain` `10.0.0`, `@react-native-async-storage/async-storage` `3.1.1`
- **Real-Time Client:** `socket.io-client` `4.8.4`
- **HTTP Client:** `axios` `1.19.0`
- **Animation & UI:** `react-native-reanimated` `4.5.1`, `react-native-safe-area-context` `5.8.0`, `react-native-screens` `4.26.1`
- **Testing & Quality:** Jest `29.6.3`, ESLint `8.19.0`, React Test Renderer `19.2.3`

### Backend Service
- **Runtime & Framework:** Node.js `>=22.11.0` (ES Modules), Express `5.2.1`
- **Language:** TypeScript `5.9.3`
- **Database & ODM:** MongoDB Community / Atlas, Mongoose `9.7.4`
- **Real-Time Engine:** Socket.IO `4.8.4`
- **Authentication & Cryptography:** `jsonwebtoken` `9.0.3`, `bcrypt` `6.0.0`, Node.js native `crypto`
- **File Uploads & Media:** `multer` `2.2.0`, `cloudinary` `2.10.0`, `streamifier` `0.1.1`
- **HTTP & Utilities:** `axios` `1.21.1`, Node.js native `fetch`, `dotenv` `17.4.2`, `cors` `2.8.6`
- **Mail Service:** `nodemailer` `10.0.12`
- **Execution & Testing:** `tsx` `4.23.1`, Node.js native test runner (`node:test`, `node:assert/strict`)

---

## 7. System Architecture

```mermaid
flowchart TD
    subgraph MobileApp["Mobile Client (Android React Native 0.86)"]
        UI["37 Screens (Auth, Civic, Map, SOS, Climate)"]
        Nav["React Navigation (Native Stack + Tabs)"]
        State["Auth, Theme & City Contexts"]
        MapEngine["MapLibre GIS Engine (10 Vector Layers)"]
        KeyStore["Android Keystore (Keychain Token Storage)"]
        UI --> Nav
        Nav --> State
        State --> KeyStore
        UI --> MapEngine
    end

    subgraph BackendAPI["Backend Service (Express 5 + TypeScript)"]
        Router["REST API Router (/api/*)"]
        SecurityMW["Security Headers, CORS & Rate Limiting"]
        AuthMW["JWT & RBAC Middleware"]
        SocketEngine["Socket.IO Server (Real-time Alerts & Chat)"]

        Router --> SecurityMW
        SecurityMW --> AuthMW
    end

    subgraph ClimateEngine["Climate & Environmental Services"]
        NAQI["CPCB 8-Pollutant NAQI Calculator"]
        WeatherProc["Meteorological Index Processor"]
        AlertClust["Environmental Alert Clustering"]
        CacheService["In-Memory TTL & Deduplication Cache"]

        NAQI --> CacheService
        WeatherProc --> CacheService
        AlertClust --> CacheService
    end

    subgraph DatabaseLayer["Data Persistence"]
        MongoDB[("MongoDB 7+ (Mongoose 9, 2dsphere GeoJSON)")]
    end

    subgraph ExternalProviders["External Gateways & Services"]
        OpenMeteo["Open-Meteo (Zero-Key Weather & AQI)"]
        CPCB["CPCB / data.gov.in (Optional API Key)"]
        OpenAQ["OpenAQ v3 (Optional API Key)"]
        Cloudinary["Cloudinary (Image Media CDN)"]
        OpenAI["OpenAI / Gemini (Optional AI Key)"]
    end

    MobileApp <-->|HTTPS / REST| Router
    MobileApp <-->|WSS / Socket.IO| SocketEngine
    AuthMW --> MongoDB
    Router --> ClimateEngine
    ClimateEngine --> OpenMeteo
    ClimateEngine -.-> CPCB
    ClimateEngine -.-> OpenAQ
    ClimateEngine -.-> OpenAI
    Router --> Cloudinary
```

---

## 8. Mobile Application Architecture

The mobile application is structured around a central Native Stack and Bottom Tab navigation hierarchy (`37` screen components across `mobile/src/screens/`):

```text
mobile/src/
├── components/          # Reusable UI components (Buttons, ChoiceChip, ButtonGroup, Cards, Headers, Modals, SafeImage)
├── config/              # Runtime & BuildConfig environment resolution (env.ts), Axios instance + cold-start/429 messaging, map constants
├── context/             # Global Context Providers (AuthContext, ThemeContext, CityContext)
├── hooks/               # Custom React hooks (useLocation, useReports, usePlaces, useHeritage, useSos, useNotifications)
├── navigation/          # AppNavigator.tsx (Native Stack Navigator & Bottom Tabs)
├── screens/             # 37 Screen Components:
│   ├── Auth:            SplashScreen, LoginScreen, SignupScreen, ForgotPasswordScreen,
│   │                    OtpVerificationScreen, ResetPasswordScreen, PasswordResetSuccessScreen
│   ├── Civic:           HomeScreen, ReportIssueScreen, ReportDetailsScreen,
│   │                    PlacesScreen, HeritageScreen
│   ├── Emergency:       SosScreen
│   ├── Community:       CommunityScreen, CreateGroupScreen, GroupDetailsScreen,
│   │                    GroupChatScreen, LeaderboardScreen, ContributionHistoryScreen, BadgesScreen
│   ├── Environmental:   WeatherScreen, AirQualityScreen, EnvironmentalMonitoringScreen,
│   │                    EnvironmentalAlertsScreen, EnvironmentalAnalyticsScreen,
│   │                    CityAssistantScreen, CityIntelligenceScreen, CitySelectorScreen
│   └── System:          MapScreen, DashboardScreen, ThemeScreen, DesignShowcaseScreen,
│                        EditProfileScreen, PrivacySecurityScreen, HelpSupportScreen, NotificationsScreen
├── services/            # Client API services (authService, reportService, placeService, socket.ts)
├── theme/               # Design token schemas and multi-theme definitions (Midnight Civic & Daylight Civic)
└── types/               # TypeScript interfaces for all business domains
```

---

## 9. Backend Architecture

The backend operates as an ES Module TypeScript application:

```text
server/src/
├── config/              # Database connection, Cloudinary configuration, Environment validation
├── controllers/         # HTTP request controllers (auth, report, sos, place, environmental, group)
├── middleware/          # Security headers, CORS origin validator, errorMiddleware, rateLimitMiddleware
├── models/              # Mongoose schemas with 2dsphere geospatial indexing and timestamps
├── routes/              # Express 5 route definitions (/api/auth, /api/reports, /api/environment, etc.)
├── scripts/             # Database verification and OpenStreetMap seeding utilities
├── services/            # Business logic and scientific computational engines:
│   ├── ai/              # CityIntelligenceAIService (Rule-based deterministic + generative adapters)
│   ├── air-quality/     # CpcbAqiCalculator, OpenMeteoAirQualityProvider, CpcbDataGovProvider
│   ├── analytics/       # ClimateAnalyticsService (Environmental trend aggregation)
│   ├── data-providers/  # Meteorological providers and shared interfaces
│   ├── environmental/   # EnvironmentalAlertService, EnvironmentalCacheService, MonitoringService
│   ├── intelligence/    # CityIntelligenceScoreService (Composite city sustainability metrics)
│   ├── location/        # IndiaLocationService (Hierarchical city/zone registry)
│   ├── smartcity/       # SmartCityCapabilitiesService (Educational carbon footprint)
│   └── weather/         # WeatherService (Calculations for Heat Index, Dew Point, VPD)
├── utils/               # JWT helper functions, badge definitions, regex sanitization
├── app.ts               # Express application initialization and middleware binding
├── server.ts            # HTTP server startup and database connection lifecycle
└── socket.ts            # Socket.IO connection handling and room-based event dispatching
```

---

## 10. Database Overview

SERPENTIS utilizes MongoDB with Mongoose schemas incorporating 2dsphere geospatial indices:

- **`User`:** Citizen credentials, role (`citizen`, `moderator`, `admin`), karma points, awarded civic badges, and preferred city.
- **`Report`:** Civic and environmental complaints containing title, category, severity, status, coordinates (`Point`), image URLs, upvotes, and duplicate references.
- **`Place` / `PublicService`:** Verified urban amenities (hospitals, police, fire, public offices) with `2dsphere` location indexing and category tagging.
- **`PlaceReview` & `PlaceFavorite`:** Community ratings (1–5 stars), written reviews, and user favorite bookmarks.
- **`SOS`:** Emergency alerts recording calling user, timestamp, coordinates, emergency type, and resolution status.
- **`Group`, `GroupMember`, `GroupMessage`:** Community organizing groups, membership rosters, and message history.
- **`WeatherObservation` & `AirQualityObservation`:** Historical and real-time environmental metrics indexed by location and timestamp.
- **`EnvironmentalAlert`:** Active and historical localized alerts for heatwaves, severe AQI, and flood hazards.
- **`MonitoringStation`:** Physical and virtual sensor stations with geographical bounding boxes.

---

## 11. Repository Directory Structure

```text
SERPENTIS/
├── .github/
│   └── workflows/
│       └── ci.yml               # Automated GitHub Actions CI workflow
├── .editorconfig                # Universal IDE formatting conventions
├── .gitattributes               # Line-ending normalisation and binary path specifications
├── .gitignore                   # Exclusions for dependencies, keystores, Android SDK, and local caches
├── CHANGELOG.md                 # Detailed milestone and release history
├── CONTRIBUTING.md              # Engineering, branching, testing, and commit conventions
├── README.md                    # Primary repository documentation
├── docs/                        # Categorized technical documentation:
│   ├── architecture/            # System, API, database, AQI, weather, and AI specifications
│   ├── deployment/              # Production deployment and Android release guides
│   ├── development/             # Installation, local configuration, and known issues
│   ├── git/                     # Git audit, repair, worktree reconciliation, and CI repair reports
│   ├── security/                # Security architecture and vulnerability audit reports
│   └── testing/                 # Test strategies, validation reports, and release hardening logs
├── documentation/               # Project report assets, screenshots, and PlantUML diagrams
├── mobile/                      # React Native 0.86 Android client application
└── server/                      # Node.js 22 + Express 5 + MongoDB backend service
```

---

## 12. Prerequisites

Before installing SERPENTIS on a Windows development workstation, verify that the following dependencies are installed and available in your environment:

| Requirement | Minimum Version | Recommended Version | Verification Command |
|---|:---:|:---:|---|
| **Operating System** | Windows 10 (64-bit) | Windows 11 (64-bit) | `winver` |
| **Node.js** | `>= 22.11.0` (LTS) | `v22.17.0` | `node -v` |
| **npm** | `>= 10.9.0` | `10.9.2` | `npm -v` |
| **Java Development Kit**| JDK 17 | JDK 21 (Temurin / Zulu) | `javac -version` |
| **Android Studio** | Hedgehog (2023.1) | Ladybug / Koala | Help $\rightarrow$ About |
| **Android SDK Platform**| API 34 | API 34 / 35 | SDK Manager |
| **Android Build-Tools** | `34.0.0` | `35.0.0` | SDK Manager |
| **MongoDB** | `>= 7.0` Community | `v7.0` / `v8.0` Local Service | `mongod --version` |
| **Git for Windows** | `>= 2.40` | `2.48+` (`autocrlf=true`) | `git --version` |

---

## 13. Complete Windows Installation Instructions

Follow these step-by-step instructions in PowerShell (Run as Administrator where appropriate) to set up your environment:

### Step 1: Configure Windows Environment Variables
Ensure your user or system environment variables contain the required paths:

```powershell
# Set JAVA_HOME (Adjust path based on your JDK installation)
[System.Environment]::SetEnvironmentVariable("JAVA_HOME", "C:\Program Files\Eclipse Adoptium\jdk-21.0.6.7-hotspot", "User")

# Set ANDROID_HOME
[System.Environment]::SetEnvironmentVariable("ANDROID_HOME", "$env:LOCALAPPDATA\Android\Sdk", "User")

# Add Platform Tools and Emulator to User PATH
$oldPath = [System.Environment]::GetEnvironmentVariable("Path", "User")
$newEntries = "$env:LOCALAPPDATA\Android\Sdk\platform-tools;$env:LOCALAPPDATA\Android\Sdk\emulator;$env:LOCALAPPDATA\Android\Sdk\cmdline-tools\latest\bin"
if ($oldPath -notlike "*platform-tools*") {
    [System.Environment]::SetEnvironmentVariable("Path", "$oldPath;$newEntries", "User")
}
```

*Restart PowerShell after updating environment variables to reload the session.*

### Step 2: Clone the Repository
```powershell
git clone https://github.com/driveid1310-ship-it/SERPENTIS.git
cd SERPENTIS
```

---

## 14. Backend Installation and Startup

```powershell
cd server

# 1. Install dependencies strictly using the committed lockfile
npm ci

# 2. Configure environment file from template
Copy-Item .env.example .env

# 3. Compile TypeScript
npm run build

# 4. Execute test suite
npm test

# 5. Launch development server with automatic reloading
npm run dev
```

The backend will initialize on `http://127.0.0.1:5000`. You can verify operational status by opening:
`http://127.0.0.1:5000/health`

---

## 15. Mobile Installation and Startup

```powershell
cd mobile

# 1. Install dependencies strictly using the committed lockfile
npm ci

# 2. Configure Android SDK local properties file
$sdkPath = "$env:LOCALAPPDATA\Android\Sdk".Replace("\", "\\")
"sdk.dir=$sdkPath" | Set-Content android\local.properties -Encoding UTF8

# 3. Verify TypeScript compilation
npx tsc --noEmit

# 4. Verify ESLint formatting
npx eslint src

# 5. Run mobile unit test suite
npm test -- --watchAll=false

# 6. Start the React Native Metro bundler
npx react-native start
```

*Leave the Metro bundler window running in its own terminal.*

---

## 16. MongoDB Setup and Configuration

SERPENTIS requires an accessible MongoDB instance (`server/src/config/database.ts`). You can run MongoDB locally via the Windows Service or connect to **MongoDB Atlas** (used for live production deployments):

### Local Windows Service
1. Download and install **MongoDB Community Server** (`>= 7.0`) from [mongodb.com](https://www.mongodb.com/try/download/community).
2. Ensure the Windows service is running:
   ```powershell
   Get-Service -Name MongoDB | Start-Service
   ```
3. Default local connection URI: `mongodb://127.0.0.1:27017/serpentis`

### MongoDB Atlas (Cloud / Production)
1. Provision an Atlas cluster and create a dedicated database user with read/write permissions.
2. Add your hosting provider's outbound IP addresses (for example, Render egress rules) in Atlas **Network Access**.
3. Configure `MONGO_URI` with the TLS `mongodb+srv://...` URI strictly in your host secret manager (never commit credentials to Git).
4. Ensure Mongoose `2dsphere` geospatial indexes are created for `Report`, `Place`, and `PublicService` proximity queries.

### Optional Database Seeding
To populate OpenStreetMap public services and heritage points for the Badlapur pilot zone (or Mumbai):
```powershell
cd server

# Badlapur pilot zone (Central / East / West bounding box via Overpass API)
npm run seed:badlapur

# Or Mumbai seed script
npx tsx src/scripts/seedMumbai.ts
```

---

## 17. Environment Variable Configuration

### Backend (`server/.env`)
Copy `server/.env.example` to `server/.env` and replace placeholder values (validated by `server/src/config/envValidation.ts`; **never** commit `.env` files or real secrets). When `NODE_ENV=production`, `envValidation.ts` aborts startup if `MONGO_URI` is missing, `JWT_SECRET` is a placeholder or `< 32` bytes, or `CORS_ORIGIN` is `*` / unset:

```ini
# Server Network & Proxy Settings
PORT=5000
NODE_ENV=development
# Use explicit comma-separated origins in production (wildcard '*' is rejected when NODE_ENV=production)
CORS_ORIGIN=http://localhost:8081,http://10.0.2.2:8081
# Leave false locally so clients cannot spoof X-Forwarded-For; set to 1 behind Render/Cloudflare reverse proxy
TRUST_PROXY=false

# Database Configuration (Local MongoDB or MongoDB Atlas mongodb+srv:// URI)
MONGO_URI=mongodb://127.0.0.1:27017/serpentis

# Security & Authentication (Non-placeholder, >= 32 bytes required in production)
JWT_SECRET=<generate-32+-byte-random-secret>
JWT_EXPIRES_IN=7d
PASSWORD_RESET_SECRET=<generate-32+-byte-random-reset-secret>

# Password Reset Email via SMTP (Optional; forgot-password returns HTTP 503 when unconfigured)
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=<your-smtp-user>
SMTP_PASSWORD=<your-smtp-password>
SMTP_FROM="SERPENTIS <no-reply@example.com>"

# Cloudinary Storage (Optional; required for civic report photo uploads; returns HTTP 503 IMAGE_UPLOAD_UNCONFIGURED when missing/placeholder)
CLOUDINARY_CLOUD_NAME=<your-cloud-name>
CLOUDINARY_API_KEY=<your-cloudinary-key>
CLOUDINARY_API_SECRET=<your-cloudinary-secret>

# External Climate & Environmental Gateways (Optional; Open-Meteo works without keys)
OPEN_METEO_BASE_URL=https://api.open-meteo.com/v1
OPEN_METEO_AQ_BASE_URL=https://air-quality-api.open-meteo.com/v1
# Keep false in production so synthetic mock values are never returned as real telemetry
ENVIRONMENTAL_ALLOW_MOCK_FALLBACK=false
WEATHERAPI_KEY=<optional-weatherapi-com-key>
WEATHERAPI_BASE_URL=https://api.weatherapi.com/v1
WEATHER_PRIMARY_PROVIDER=auto
DATA_GOV_IN_API_KEY=<optional-datagov-in-api-key>
DATA_GOV_IN_AQI_RESOURCE_ID=3b01bcb8-0b14-4abf-b6f2-c1bfd384ba69
OPENAQ_API_BASE_URL=https://api.openaq.org/v3
OPENAQ_API_KEY=<optional-openaq-api-key>
IMD_API_BASE_URL=https://api.imd.gov.in
IMD_API_KEY=<optional-imd-api-key>
IMD_JWT_TOKEN=<optional-imd-jwt-token>

# Optional Generative AI City Assistant (none | openai | gemini)
AI_PROVIDER=none
OPENAI_API_KEY=<optional-openai-api-key>
OPENAI_MODEL=gpt-4o-mini
GEMINI_API_KEY=<optional-gemini-api-key>
GEMINI_MODEL=gemini-2.0-flash

# Optional Firebase Cloud Messaging HTTP v1 & Error Monitoring Webhook
FIREBASE_PROJECT_ID=
FIREBASE_CLIENT_EMAIL=
FIREBASE_PRIVATE_KEY=
FIREBASE_SERVICE_ACCOUNT_JSON=
ERROR_REPORTING_WEBHOOK_URL=
```

See [Environment Configuration Guide](docs/development/ENVIRONMENT_CONFIGURATION.md) and [Production Deployment Guide](docs/deployment/DEPLOYMENT.md) for the complete variable reference and production startup validation rules.

### Mobile Configuration (`mobile/src/config/env.ts` & Gradle)
The mobile application resolves its API and Socket.IO endpoints via Gradle `BuildConfig.API_BASE_URL` and `SerpentisConfigModule`:
- **Android Emulator (`__DEV__`):** Resolves automatically to `http://10.0.2.2:5000/api` (`DEV_TARGET = 'emulator'`).
- **Physical Device (`__DEV__`):** Pass `-PSERPENTIS_API_URL=http://<LAN_IP>:5000/api` (or use `adb reverse tcp:5000 tcp:5000` with `-PSERPENTIS_API_URL=http://localhost:5000/api`), or temporarily adjust `DEV_TARGET` / `DEV_LAN_HOST` in `mobile/src/config/env.ts`.
- **Production Release (`!__DEV__`):** Must be compiled with an explicit `https://` API base URL via `-PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api` (or `SERPENTIS_API_BASE_URL`). Cleartext HTTP and local/LAN addresses are blocked (`validateProductionApiUrl`). `mobile/src/services/socket.ts` automatically strips `/api` to connect Socket.IO to the HTTPS origin.

---

## 18. Android Emulator Setup

1. Open **Android Studio**.
2. Open the **Virtual Device Manager** (Tools $\rightarrow$ Device Manager).
3. Select **Create Device** $\rightarrow$ **Phone** (e.g., Pixel 7 or Pixel 8).
4. Select a system image: **UpsideDownCake (API 34)** or **VanillaIceCream (API 35)** with Google APIs (x86_64).
5. Finish creation and launch the emulator.
6. Once the emulator has booted to the home screen, open a new PowerShell terminal from the repository root:
   ```powershell
   cd mobile
   npx react-native run-android
   ```
The CLI will build the native debug APK and deploy it automatically onto the active emulator.

---

## 19. Physical Android Device Setup

1. Connect your physical Android phone to your PC via a USB data cable.
2. Enable **Developer Options** and turn on **USB Debugging** on your phone.
3. Verify your device is recognized:
   ```powershell
   adb devices
   ```
4. Set up port forwarding so the device can access your local backend and Metro bundler:
   ```powershell
   adb reverse tcp:8081 tcp:8081
   adb reverse tcp:5000 tcp:5000
   ```
5. Install and launch the application from the repository root:
   ```powershell
   cd mobile
   npx react-native run-android
   ```

---

## 20. API Configuration

The SERPENTIS backend exposes the following primary REST endpoints:

| Domain | Route Prefix | Primary Operations |
|---|---|---|
| **System Health & Ready** | `GET /health`, `GET /ready` | Liveness, MongoDB state/retries, provider readiness, ops telemetry, and cache stats |
| **Authentication & Privacy** | `/api/auth` | `/register`, `/login`, `/logout`, `/request-password-reset`, `/verify-reset-otp`, `/reset-password`, `/me` (`GET`/`PATCH`/`DELETE`), `/change-password`, `/me/export` |
| **Civic Reports & Media** | `/api/reports` | `/` (list/create), `/near`, `/search`, `/stats`, `/upload-image`, `/:id` (`GET`/`PUT`/`DELETE`), `/:id/upvote`, `/:id/observe`, `/:id/status`, `/:id/verify`, `/:id/priority` |
| **Comments** | `/api/comments` | `/:reportId` (`GET`/`POST`), `/:commentId` (`DELETE`) |
| **Notifications & Push** | `/api/notifications` | `/`, `/read-all`, `/:id/read`, `/:id` (`DELETE`), `/devices/status`, `/devices`, `/devices/unregister`, `/devices/:token` |
| **Public Services**| `/api/public-services`| `/` (list/filter), `/search`, `/nearby`, `/category/:category`, `/:id` |
| **Places & Heritage**| `/api/places` | `/` (list), `/search`, `/nearby`, `/:id`, `/:id/review`, `/:id/favorite` |
| **Emergency SOS** | `/api/sos` | `/` (`GET`/`POST`), `/near`, `/:id` (`PATCH` resolve) |
| **Community Groups**| `/api/groups` | `/` (`GET`/`POST`), `/my`, `/:id`, `/:id/members`, `/:id/join`, `/:id/leave`, `/:id/messages` |
| **Environmental** | `/api/environment` | `/weather`, `/aqi`, `/overview`, `/monitoring`, `/readings`, `/alerts`, `/alerts/history`, `/analytics`, `/map-layers`, `/assistant/ask`, `/assistant/summary`, `/assistant/analyze-image`, `/scores`, `/smart-city`, `/carbon-estimate`, `/preferences` |
| **User Profile** | `/api/users` | `/leaderboard`, `/me/contributions`, `/me/badges` |
| **Administration** | `/api/admin` | `/dashboard`, `/reports`, `/users`, `/diagnostics/smtp/verify` |

Detailed request/response schemas are documented in [API Documentation](docs/architecture/API_DOCUMENTATION.md).

---

## 21. Testing Instructions

### Unified Workspace Pipeline Check
From the repository root:
```powershell
# Run complete verification across backend build, backend tests, mobile types, linting, and Jest:
npm run check:all

# Run all test suites across backend and mobile:
npm test
```

### Run Backend Unit & Integration Tests
```powershell
cd server
npm test
```
*Executes `95` automated tests (`16` suites across `18` test files in `server/tests/`) verifying CPCB NAQI math, meteorological indicators, environmental caching, anti-spoof rate limiting (`TRUST_PROXY`), JWT `tokenVersion` revocation, cascade deletions, Socket.IO Engine.IO v4 handshakes/rooms/reconnects, multipart JPEG/Cloudinary uploads, WeatherAPI failover, FCM HTTP v1 dispatch, and SMTP diagnostics.*

### Run Mobile Unit Tests & Maestro E2E Smoke Suite
```powershell
cd mobile
npm test -- --watchAll=false

# Device/emulator smoke flows (requires Maestro CLI + running Android device/emulator)
maestro test .maestro/
```
*Executes `70` Jest tests across `12` suites in `mobile/__tests__/` covering `useLocation`, `SafeImage` & image upload error handling, Axios cold-start/429 normalization, citizen report RBAC & navigation, notification deep linking, ProGuard R8 config rules, and Maestro flow copy checks.*

---

## 22. TypeScript and ESLint Commands

### Root Workspace Commands
```powershell
# Typecheck both server and mobile simultaneously
npm run typecheck

# Lint mobile source code
npm run lint

# Build backend
npm run build
```

### Backend Direct Validation
```powershell
cd server
npm run build
npm run typecheck
```

### Mobile Direct Validation
```powershell
cd mobile
npm run typecheck
npm run lint
```

---

## 23. Android Debug Build Instructions

To build a standalone debug APK without starting the Metro runner automatically:

```powershell
cd mobile\android
.\gradlew.bat clean
.\gradlew.bat assembleDebug
```

The resulting debug APK is located at:
`mobile\android\app\build\outputs\apk\debug\app-debug.apk`

---

## 24. Android Release Build Instructions and Signing Limitations

### Unsigned Release APK & AAB (R8 Verified)
Optimized, obfuscated release binaries can be built with R8 enabled against the live Render backend:

```powershell
cd mobile\android
.\gradlew.bat assembleRelease bundleRelease -PENABLE_PROGUARD=true -PSERPENTIS_API_URL=https://serpentis-api.onrender.com/api
```
Outputs: `mobile\android\app\build\outputs\apk\release\app-release-unsigned.apk` and `mobile\android\app\build\outputs\bundle\release\app-release.aab` (unsigned until release keystore credentials are supplied).

### Production Signed Release APK Requirements
In accordance with professional security best practices, the production Android release keystore is **intentionally not committed** to this public repository.

To generate a signed production release:
1. Generate your release signing key:
   ```powershell
   keytool -genkeypair -v -storetype PKCS12 -keystore serpentis-release-key.keystore -alias serpentis-key-alias -keyalg RSA -keysize 2048 -validity 10000
   ```
2. Copy `mobile/android/keystore.properties.example` to `mobile/android/keystore.properties`.
3. Fill in the absolute path to your keystore and passwords in `keystore.properties`.
4. Run from `mobile\android`:
   ```powershell
   .\gradlew.bat assembleRelease
   ```
See [Android Release Guide](docs/deployment/ANDROID_RELEASE_GUIDE.md) for complete Play Store bundle (`bundleRelease`) deployment instructions.

---

## 25. Security Considerations

- **Zero Secret Infiltration:** The repository history is audited and contains zero production keys, database passwords, or private certificates.
- **Excluded Config Files:** `.gitignore` excludes `server/.env`, `mobile/android/local.properties`, `keystore.properties`, `*.keystore`, and build artifacts.
- **Safe Environment Templates:** Safe examples are provided in `server/.env.example` and `mobile/android/keystore.properties.example`.
- **Defensive Headers:** All API responses enforce `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, and `Referrer-Policy: no-referrer`.
- **Sanitized Regular Expressions:** User-submitted search queries are sanitized through an `escapeRegex` utility to prevent Regular Expression Denial of Service (ReDoS) attacks.
- Review our full [Security Architecture](docs/security/SECURITY.md) and [Phase 2 Release Security Audit](docs/security/RELEASE_SECURITY_AUDIT.md).

---

## 26. Environmental Data Accuracy and Limitations

### CPCB NAQI Compliance
- Calculations follow the official Indian Central Pollution Control Board (CPCB) methodology.
- Requires measurements for at least three pollutants, with at least one being $PM_{2.5}$ or $PM_{10}$.
- AQI is determined by the **maximum sub-index**, never by mathematical averaging.

### Provenance Safeguard
- **Official Station Data:** Tagged with `isOfficialAqi: true` and includes registered station metadata.
- **Numerical / Satellite Model Estimates:** Tagged with `isOfficialAqi: false` and explicitly labeled as `Modeled Estimate`.
- Modeled estimates must **never** be presented or relied upon as certified regulatory compliance data.

---

## 27. External Service Dependencies

| Provider / Service | Protocol | Key Required? | Purpose in SERPENTIS | Fallback Behavior |
|---|---|:---:|---|---|
| **WeatherAPI.com** | HTTPS / REST | Yes | Primary live weather, 24h hourly, and 3-day forecasts (`WEATHERAPI_KEY`) | Cooldown-managed automatic fallback to Open-Meteo / stale cache |
| **Open-Meteo** | HTTPS / REST | **No** | Automatic weather fallback & modeled AQI (CAMS) | Zero-key fallback (`WEATHER_PRIMARY_PROVIDER=openmeteo` or `auto` fallback; non-commercial CC BY 4.0) |
| **CPCB / data.gov.in** | HTTPS / REST | Yes | Official Indian regulatory station observations | Falls back to Open-Meteo modeled data |
| **OpenAQ v3** | HTTPS / REST | Yes | Global open air quality sensor network | Falls back to Open-Meteo modeled data |
| **IMD** | HTTPS / REST | Yes | India Meteorological Department official alerts | Falls back to algorithmic alert clustering |
| **Cloudinary** | HTTPS / REST | Yes | Cloud hosting and resizing for civic report photos | Returns HTTP `503` (`IMAGE_UPLOAD_UNCONFIGURED`) when missing/placeholder; text-only reports and `SafeImage` UI fallbacks continue working normally |
| **SMTP Server** | SMTP / TLS | Yes | Password reset OTP email delivery via Nodemailer | Reset flow returns HTTP `503` until configured |
| **OpenAI / Gemini** | HTTPS / REST | Yes | Generative conversational City Assistant & multimodal image analysis | Deterministic rule-based QA fallback (`analyze-image` reports unavailable cleanly) |
| **MapLibre Tiles** | HTTPS / Vector | No | Base vector tiles for GIS mapping | GeoJSON layer styling fallback |

---

## 28. Current Known Issues

1. **Render Free Tier Cold Starts & Non-Commercial Licensing Notice:**
   - `https://serpentis-api.onrender.com` runs live on a Render Free instance that spins down after inactivity (`~15m` idle -> initial cold-start latency up to ~30s; Axios client timeout is `30000` ms in `mobile/src/config/axios.ts`). WeatherAPI.com serves live weather cleanly via `WEATHERAPI_KEY`, while the Open-Meteo free fallback is non-commercial CC BY 4.0 only unless upgraded before commercial release.
2. **Optional Government Environmental & AI Keys:**
   - Live Render currently provisions `MONGO_URI`, `WEATHERAPI_KEY`, `SMTP_*` (`email.ready: true`), and `CLOUDINARY_*` (`imageUpload.configured: true`) as verified by `GET /health`. Official ground-station telemetry keys (`DATA_GOV_IN_API_KEY`, `OPENAQ_API_KEY`, `IMD_*`) and LLM keys remain optional (modeled CAMS AQI and deterministic City Assistant fallback remain active cleanly).
3. **Offline GIS Region Downloads & Firebase Device Config:**
   MapLibre currently caches viewed tiles via HTTP; bundled offline MBTiles regions remain planned (Milestone 16). Backend FCM HTTP v1 dispatch and Android O+ notification channels are implemented, awaiting Firebase Console `google-services.json` and `FIREBASE_*` credentials for live background push.
4. **In-Memory Rate Limiting & Release Signing:**
   Rate limiters (`rateLimitMiddleware.ts`) are single-process in-memory buckets (`operations.rateLimitStore: "in-memory"`), and release builds emit unsigned `.apk`/`.aab` bundles until owner `keystore.properties` is provided (Windows nested paths should build from a short root to stay under Ninja 260-char `MAX_PATH`).
5. See [Known Issues Log](docs/development/KNOWN_ISSUES.md) for complete technical tracking.

---

## 29. Current Development and Deployment Status

SERPENTIS has completed **MVP Phases 1–9**:
- **Live Backend Service (Render + MongoDB Atlas):** Deployed on Render at `https://serpentis-api.onrender.com` (REST base `/api`, Socket.IO at root, `GET /health` & `GET /ready` verified `200 OK`) connected to **MongoDB Atlas** (`22` Mongoose models, compound `2dsphere` indexes) with live `WeatherAPI.com`, `SMTP`, and `Cloudinary` configured.
- **Verified Locally & in CI:** GitHub Actions CI (`Backend Build & Tests`, `Mobile TypeScript, ESLint & Jest`, `Git Hygiene & Secret Checks`, and `Android Release Build (R8)` in `.github/workflows/ci.yml`), `95` backend `node:test` tests (`16` suites), `70` mobile Jest tests (`12` suites), mobile `tsc` & `eslint src` (`0` errors), Android R8 `assembleRelease` & `bundleRelease`, and `mobile/.maestro/` smoke flows (see [Android Release Guide](docs/deployment/ANDROID_RELEASE_GUIDE.md)).
- **Remaining Operational / Post-MVP Items:** Always-On Render upgrade + commercial data licenses before public monetization, optional gov telemetry/AI keys, owner upload keystore for signed Play Store `.aab`, Firebase Console `FIREBASE_*` + `google-services.json`, and Roadmap Milestones 15–18 (see [Production Deployment Guide](docs/deployment/DEPLOYMENT.md)).

---

## 30. Development Roadmap

- [x] **Milestones 1–5 (Foundations):** Initial mobile app, Express server, JWT auth, MongoDB schemas.
- [x] **Milestones 6–10 (Civic Expansion):** GeoJSON 2dsphere places, community groups, heritage reviews, SOS alerts.
- [x] **Milestones 11–14 (Climate & Smart City):** CPCB NAQI calculation engine, 10-layer MapLibre GIS, atmospheric indices, alert clustering.
- [x] **Phase 2 Hardening:** Android RC1 readiness, security auditing, CI automation, and Git hygiene hardening.
- [x] **Autonomous MVP Phases 1–9:** Citizen lifecycle/RBAC, JWT revocation (`tokenVersion`) & privacy export/delete, clustered MapLibre GIS, notification deep-links, FCM HTTP v1 service + Android channels, compound `2dsphere` spatial indexes, DB retry/ALB timeouts, R8 release APK/AAB verification, Maestro smoke flows & `Android Release Build (R8)` CI.
- [ ] **Milestone 15 (Municipal Dashboard):** Web-based administrative console for municipal corporation staff.
- [ ] **Milestone 16 (Full Offline Maps):** Packaged MBTiles vector tile sets for offline emergency operations.
- [ ] **Milestone 17 (Automated Sensor Ingestion):** MQTT broker integration for municipal IoT air and water sensors.
- [ ] **Milestone 18 (Pan-India Regionalization):** Localization into Hindi, Marathi, Tamil, and Kannada.

---

## 31. Contribution Instructions

We welcome contributions! Please adhere to our project guidelines:
1. Read the [Contributing Guide](CONTRIBUTING.md) before submitting pull requests.
2. Maintain branch naming conventions: `feat/*`, `fix/*`, `docs/*`, `chore/*`.
3. Never commit sensitive files (`.env`, `*.keystore`, `local.properties`).
4. Ensure all backend tests (`npm test` in `server/`) and mobile checks (`npx tsc --noEmit` in `mobile/`) pass before requesting a review.
5. Write clear, conventional commit messages (`feat: ...`, `fix: ...`, `docs: ...`).

---

## 32. License Information

This repository contains proprietary and project-internal code (`mobile/package.json: "private": true`). Selected backend components specify an ISC license in `server/package.json`. No universal open-source license has been published at the root level.

All rights are reserved by the SERPENTIS project authors. Unauthorized commercial distribution or publication is strictly prohibited. For licensing inquiries, contact the repository maintainers.

---

## 33. AI-Assisted Development Disclosure

AI coding agents, primarily Antigravity, generated much of the implementation. My contributions included product planning, requirements, technical specifications, architectural direction, development coordination, testing, debugging, code review and functionality verification.

All automated checks (`tsc`, `eslint`, Jest, Node tests, and Gradle `assembleDebug`) were executed against the local codebase, and unconfigured integrations (Render hibernation/WAF, hosted `SMTP_*`/`CLOUDINARY_*`, keyed AQI telemetry, release signing) remain explicitly documented.
