# Urban Air Quality Assistant

[![CI](https://github.com/llkumar264-oss/AeroNexaX-Next-Gen-Air-Intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/llkumar264-oss/AeroNexaX-Next-Gen-Air-Intelligence/actions/workflows/ci.yml)

**Challenge 6 — Urban Air Quality Assistant:** Build a GenAI assistant that helps families and communities reduce their daily exposure to winter smog with low-emission daily routines, indoor air quality hacks, sustainable alternatives, and clear, location- and lifestyle-tailored explanations of direct impact.

Pick a place and you get live pollution data, the cleanest and dirtiest hours of the next day, and a quantified plan for your household in cigarette equivalents and kilograms of CO₂. Gemini explains the plan in your language (8 Indian languages supported). It never invents the numbers: a deterministic exposure model calculates every figure, and the AI only explains and personalises them.

## Problem statement alignment

| Problem statement requirement          | Feature                                                                                                                                                                                        | Key file(s)                                                                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Low-emission daily routines**        | Ranked household action plan & hour-by-hour schedule timed to the cleanest windows, plus the **Go outside?** activity planner                                                                  | [src/domain/planner.js](src/domain/planner.js), [src/domain/windows.js](src/domain/windows.js), [src/domain/activity.js](src/domain/activity.js)                                             |
| **Indoor air quality hacks**           | Interactive **Indoor lab** & home-habit actions (removing incense/smoking, sealing draughts, kitchen exhaust, DIY box-fan filter vs purifier)                                                  | [src/domain/exposure.js](src/domain/exposure.js), [public/js/components/indoorLab.js](public/js/components/indoorLab.js)                                                                     |
| **Sustainable alternatives**           | Cleaner commute swaps (metro, bus, cycle, WFH) and cooking/heating swaps (induction, electric heater) with **kg CO₂/week** saved                                                               | [src/domain/planner/actions.js](src/domain/planner/actions.js), [src/domain/exposure.js](src/domain/exposure.js)                                                                             |
| **Tailored to location and lifestyle** | Live Open-Meteo air data for any city/coordinates + household profile (size, sensitive members, commute mode/distance, home ventilation, 8 Indian languages)                                   | [src/services/airQuality.js](src/services/airQuality.js), [src/services/geocoding.js](src/services/geocoding.js), [public/js/components/profileForm.js](public/js/components/profileForm.js) |
| **Clearly explaining direct impact**   | Every action quantified in **−% PM2.5 exposure**, **cigarettes avoided/week**, and **kg CO₂/week**, explained in plain language by Gemini                                                      | [src/domain/exposure.js](src/domain/exposure.js), [src/services/assistant.js](src/services/assistant.js), [public/js/components/planView.js](public/js/components/planView.js)               |
| **Families AND communities**           | Household plan + shareable WhatsApp/calendar alerts for families; **Community air watch** with Gemini triage, formal complaint letters, neighbour confirmations, radar, and moderator tracking | [src/domain/complaints.js](src/domain/complaints.js), [src/services/complaints.js](src/services/complaints.js), [public/js/components/community.js](public/js/components/community.js)       |

## Architecture

```mermaid
flowchart LR
  Browser["Browser (Vanilla ES Modules + /shared)"] -->|"HTTPS JSON"| Express["Express 5 API (Helmet, Rate Limit, Zod)"]
  Express -->|"airQuality.js / geocoding.js"| OpenMeteo["Open-Meteo (CAMS + Geocoding)"]
  Express -->|"Pure Domain Engine"| Domain["src/domain/ (AQI, Exposure, Windows, Planner)"]
  Express -->|"Numeric Context Only"| Gemini["Google Gemini (@google/genai)"]
  Express -->|"Pluggable Store"| Store["Memory / Google Cloud Firestore"]
```

### Data-flow sequence

```mermaid
sequenceDiagram
  participant B as Browser
  participant A as Express API
  participant O as Open-Meteo
  participant P as Domain Planner
  participant G as Gemini AI
  B->>A: POST /api/plan (location, profile, language)
  A->>O: Fetch current & 96h PM2.5 (rounded ~1 km, TTL cached)
  O-->>A: Hourly & current pollutants
  A->>P: buildPlan(profile, conditions)
  P-->>A: Quantified actions, schedule, cigarette & CO₂ totals
  A->>G: explainPlan(numeric CONTEXT only, JSON schema)
  G-->>A: Validated narrative (or deterministic rule fallback)
  A-->>B: 200 OK (plan + narrative, Cache-Control: no-store)
```

### Module map

- `src/domain/`: Pure, side-effect-free modules shared with the browser via `/shared` (`aqi.js`, `activity.js`, `complaints.js`, `constants.js`, `exposure.js`, `math.js`, `windows.js`, and `planner/` split into `scenario.js`, `actions.js`, `schedule.js`, `summary.js`, `index.js`).
- `src/services/`: Upstream and persistence adapters (`airQuality.js`, `geocoding.js`, `assistant.js`, `assistantPrompts.js`, `complaints.js`, `complaintStore.js`).
- `src/routes/`: Express routers (`api.js`, `complaints.js`), strict Zod schemas (`schemas.js`), and auth/validation helpers (`validate.js`).
- `src/lib/`: Cross-cutting infrastructure (`cache.js`, `constants.js`, `errors.js` with `ERROR_CODES`, `http.js`, `logger.js`).
- `public/js/`: Vanilla ES module frontend (`main.js` bootstrap, `controller.js` orchestration, `state.js` reactive store, `api.js`, `dom.js`, `router.js`, `share.js`, `storage.js`, and modular `components/`).
- `public/styles/`: Modular CSS imported via `main.css` (`tokens.css`, `base.css`, `layout.css`, `components/*.css`, `utilities.css`).

## Design decisions & trade-offs

- **Deterministic physics + LLM explanation (not LLM-generated numbers):** All PM2.5 reductions, cigarette equivalents, and CO₂ savings are computed in `src/domain/` using literature constants. Gemini only translates and personalises verified numbers, eliminating hallucinated health advice and allowing instant offline fallback.
- **Shared `/shared` domain modules without a bundler:** Serving `src/domain/` directly to the browser guarantees the **Indoor lab** and **Go outside?** planner run the exact same equations as the backend with zero build step (~30 KB gzipped).
- **Zero-framework frontend & strict CSP:** Using `dom.js` (`textContent` only, no `innerHTML`) enables `require-trusted-types-for 'script'` and `script-src-attr 'none'` without runtime overhead.
- **Pluggable complaint store:** In-memory storage works with zero setup; Firestore (`COMPLAINTS_STORE=firestore`) persists reports across Cloud Run instances using ~11 km grid-cell keys so nearby queries need no composite index.

## Environment variables

| Variable                    | Default            | Purpose                                                                    |
| --------------------------- | ------------------ | -------------------------------------------------------------------------- |
| `PORT`                      | `8080`             | HTTP listen port                                                           |
| `NODE_ENV`                  | `production`       | Runtime environment (`production` enforces secret checks)                  |
| `LOG_LEVEL`                 | `info`             | Structured JSON log threshold (`debug`, `info`, `warn`, `error`, `silent`) |
| `GEMINI_API_KEY`            | `""`               | Gemini API key (optional; rule-based fallback used if unset)               |
| `GOOGLE_GENAI_USE_VERTEXAI` | `false`            | Use Vertex AI ADC instead of an API key on Cloud Run                       |
| `GOOGLE_CLOUD_PROJECT`      | `""`               | GCP project ID for Vertex AI / Firestore                                   |
| `GOOGLE_CLOUD_LOCATION`     | `us-central1`      | Vertex AI region                                                           |
| `GEMINI_MODEL`              | `gemini-3.6-flash` | Gemini model identifier                                                    |
| `GEMINI_TIMEOUT_MS`         | `20000`            | Abort timeout for Gemini calls                                             |
| `UPSTREAM_TIMEOUT_MS`       | `8000`             | Abort timeout for Open-Meteo calls                                         |
| `COMPLAINTS_STORE`          | `memory`           | `memory` or `firestore`                                                    |
| `FIRESTORE_DATABASE_ID`     | `""`               | Named Firestore database ID (optional)                                     |
| `COMPLAINT_SALT`            | random (memory)    | >=32-char salt for IP hashing (required in production with Firestore)      |
| `ADMIN_TOKEN`               | `""`               | >=32-char bearer token enabling complaint moderation                       |
| `RATE_LIMIT_API`            | `120`              | General `/api` requests per minute per IP                                  |
| `RATE_LIMIT_AI`             | `10`               | AI endpoint requests per minute per IP                                     |
| `RATE_LIMIT_REPORTS`        | `5`                | Complaint submissions per 10 minutes per IP                                |

## Run locally

```bash
npm install
cp .env.example .env        # add GEMINI_API_KEY (optional)
npm run dev                 # http://localhost:8080
```

Without a key the app still works fully. Plans are calculated and explained by rules instead of Gemini.

```bash
npm run check               # ESLint (--max-warnings=0), Stylelint, html-validate, tsc typecheck, node --test
npm run test:coverage       # Unit + HTTP integration + accessibility tests with coverage
npm run format              # Prettier format check/write
```

## Deploy to Google Cloud Run

**With Vertex AI** (recommended: no API key; uses the service account):

```bash
gcloud services enable run.googleapis.com aiplatform.googleapis.com cloudbuild.googleapis.com
gcloud run deploy urban-air-quality-assistant \
  --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars GOOGLE_GENAI_USE_VERTEXAI=true,GOOGLE_CLOUD_PROJECT=$(gcloud config get-value project),GOOGLE_CLOUD_LOCATION=us-central1
```

**Durable community reports with Firestore:**

```bash
gcloud run services update urban-air-quality-assistant --region asia-south1 \
  --update-env-vars COMPLAINTS_STORE=firestore,COMPLAINT_SALT=$(openssl rand -hex 16) \
  --update-secrets ADMIN_TOKEN=uaqa-admin-token:latest
```

## Data and credits

Air quality: [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) (Copernicus CAMS). Geocoding: Open-Meteo. AI: Google Gemini via `@google/genai`. Index breakpoints: CPCB NAQI and US EPA AQI (2024 PM2.5 update). Guidelines: WHO 2021.

This is not medical advice. Get urgent help for chest pain, severe breathlessness or confusion.
