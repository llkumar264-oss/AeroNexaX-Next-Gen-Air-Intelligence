# Urban Air Quality Assistant

[![CI](https://github.com/llkumar264-oss/AeroNexaX-Next-Gen-Air-Intelligence/actions/workflows/ci.yml/badge.svg)](https://github.com/llkumar264-oss/AeroNexaX-Next-Gen-Air-Intelligence/actions/workflows/ci.yml)

A smog-season companion for families. Pick a place and you get live pollution data, the cleanest and dirtiest hours of the next day, and a plan for your household. The plan shows how much each change cuts the PM2.5 you breathe, counted in cigarette equivalents and kilograms of CO₂.

Gemini explains the plan in your language. It never invents the numbers: a transparent exposure model calculates every figure, and the AI only explains and personalises them.

## How this meets the challenge

| Problem statement requirement          | Feature                                                                                                                                                                                        | Key file(s)                                                                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Low-emission daily routines**        | Ranked household action plan & hour-by-hour schedule timed to the cleanest windows, plus the **Go outside?** activity planner                                                                  | [src/domain/planner.js](src/domain/planner.js), [src/domain/windows.js](src/domain/windows.js), [src/domain/activity.js](src/domain/activity.js)                                             |
| **Indoor air quality hacks**           | Interactive **Indoor lab** & home-habit actions (removing incense/smoking, sealing draughts, kitchen exhaust, DIY box-fan filter vs purifier)                                                  | [src/domain/exposure.js](src/domain/exposure.js), [public/js/components/indoorLab.js](public/js/components/indoorLab.js)                                                                     |
| **Sustainable alternatives**           | Cleaner commute swaps (metro, bus, cycle, WFH) and cooking/heating swaps (induction, electric heater) with **kg CO₂/week** saved                                                               | [src/domain/planner.js](src/domain/planner.js), [src/domain/exposure.js](src/domain/exposure.js)                                                                                             |
| **Tailored to location and lifestyle** | Live Open-Meteo air data for any city/coordinates + household profile (size, sensitive members, commute mode/distance, home ventilation, 8 Indian languages)                                   | [src/services/airQuality.js](src/services/airQuality.js), [src/services/geocoding.js](src/services/geocoding.js), [public/js/components/profileForm.js](public/js/components/profileForm.js) |
| **Clearly explaining direct impact**   | Every action quantified in **−% PM2.5 exposure**, **cigarettes avoided/week**, and **kg CO₂/week**, explained in plain language by Gemini                                                      | [src/domain/exposure.js](src/domain/exposure.js), [src/services/assistant.js](src/services/assistant.js), [public/js/components/planView.js](public/js/components/planView.js)               |
| **Families AND communities**           | Household plan + shareable WhatsApp/calendar alerts for families; **Community air watch** with Gemini triage, formal complaint letters, neighbour confirmations, radar, and moderator tracking | [src/domain/complaints.js](src/domain/complaints.js), [src/services/complaints.js](src/services/complaints.js), [public/js/components/community.js](public/js/components/community.js)       |

## How this meets the challenge

| Problem statement requirement          | Feature                                                                                                                                                                                        | Key file(s)                                                                                                                                                                                  |
| -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Low-emission daily routines**        | Ranked household action plan & hour-by-hour schedule timed to the cleanest windows, plus the **Go outside?** activity planner                                                                  | [src/domain/planner.js](src/domain/planner.js), [src/domain/windows.js](src/domain/windows.js), [src/domain/activity.js](src/domain/activity.js)                                             |
| **Indoor air quality hacks**           | Interactive **Indoor lab** & home-habit actions (removing incense/smoking, sealing draughts, kitchen exhaust, DIY box-fan filter vs purifier)                                                  | [src/domain/exposure.js](src/domain/exposure.js), [public/js/components/indoorLab.js](public/js/components/indoorLab.js)                                                                     |
| **Sustainable alternatives**           | Cleaner commute swaps (metro, bus, cycle, WFH) and cooking/heating swaps (induction, electric heater) with **kg CO₂/week** saved                                                               | [src/domain/planner.js](src/domain/planner.js), [src/domain/exposure.js](src/domain/exposure.js)                                                                                             |
| **Tailored to location and lifestyle** | Live Open-Meteo air data for any city/coordinates + household profile (size, sensitive members, commute mode/distance, home ventilation, 8 Indian languages)                                   | [src/services/airQuality.js](src/services/airQuality.js), [src/services/geocoding.js](src/services/geocoding.js), [public/js/components/profileForm.js](public/js/components/profileForm.js) |
| **Clearly explaining direct impact**   | Every action quantified in **−% PM2.5 exposure**, **cigarettes avoided/week**, and **kg CO₂/week**, explained in plain language by Gemini                                                      | [src/domain/exposure.js](src/domain/exposure.js), [src/services/assistant.js](src/services/assistant.js), [public/js/components/planView.js](public/js/components/planView.js)               |
| **Families AND communities**           | Household plan + shareable WhatsApp/calendar alerts for families; **Community air watch** with Gemini triage, formal complaint letters, neighbour confirmations, radar, and moderator tracking | [src/domain/complaints.js](src/domain/complaints.js), [src/services/complaints.js](src/services/complaints.js), [public/js/components/community.js](public/js/components/community.js)       |

## What it does

A dashboard app with six views: **Overview, My plan, Go outside?, Indoor lab, Community, Ask AI**.

| Need                                            | Feature                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| _How bad is it right now?_                      | **Overview dashboard**: a KPI strip (index, PM2.5 vs WHO, cigarette equivalent, cleanest window, open reports nearby), a gauge with the dominant pollutant, a 24 h forecast with clean and peak windows, a **4-day outlook** that flags the best day, all six pollutants vs WHO, and saved-place tiles. Switch between India NAQI and US AQI.                                                                                                                     |
| _What should my family do today?_               | **AI brief + household plan**: the headline, impact and top three actions from Gemini on the overview. The full plan is ranked by measured impact: **−% exposure, cigarettes avoided per week, kg CO₂ per week**, with honest trade-off labels, an hour-by-hour schedule and a tracker for the actions you pledge to take.                                                                                                                                        |
| _When can the kids play, or when should I run?_ | **Go outside?** planner: pick an activity and a duration. You get the best start time, a verdict (go / with care / N95 only / move indoors), the inhaled dose at the best time vs now vs the worst time vs with a mask, a 24-hour suitability strip, and one-click **add to calendar**.                                                                                                                                                                           |
| _What if I seal the windows or buy a purifier?_ | **Indoor lab**: a live physics model of one room, running the same code as the server.                                                                                                                                                                                                                                                                                                                                                                            |
| _Someone is burning garbage on my street._      | **Community air watch**: report a source (8 categories). **Gemini triages it**, routes it to the right authority and **drafts a formal complaint letter**. Nearby duplicates become neighbour confirmations, one per person. The dashboard shows KPIs, a **radar of reports by real bearing and distance**, a category breakdown, a 7-day trend and a filterable list. A token-protected **moderator** can mark reports in review or resolved, with public notes. |
| _I have a specific question._                   | **Ask AI**: Gemini answers using your live air data and household context, plus a myth-vs-fact section.                                                                                                                                                                                                                                                                                                                                                           |
| _Tell my family and neighbours._                | **Share** a ready-made smog alert (native share sheet or clipboard, for WhatsApp or society groups) and export the clean-air window as an **.ics calendar event** with a reminder.                                                                                                                                                                                                                                                                                |

The interface breathes with the data: the accent colour and a haze layer thicken as the air gets worse. Explanations come in 8 Indian languages.

## How the numbers are made

```
              ┌───────────────┐      ┌────────────────────────┐
 Open-Meteo ─▶│ airQuality    │─────▶│ domain/ (pure JS)      │──▶ plan JSON ──▶ UI
 (CAMS model) │ cache + round │      │  aqi.js      indices   │        ▲
              └───────────────┘      │  windows.js  timing    │        │
                                     │  exposure.js physics   │   assistant.js
 Household profile ─────────────────▶│  planner.js  actions   │── Gemini (explains,
                                     └────────────────────────┘    never computes)
```

- **Indoor air** uses the standard single-zone mass balance  
  `C_in = (P·a·C_out + E/V) / (a + k + CADR/V)`  
  with penetration, air exchange, deposition, filter CADR and indoor source emissions.
- **Dose** = concentration × breathing rate × hours, across sleep, home, commute, exercise and errands.
- **Cigarette equivalent**: 22 µg/m³ of PM2.5 for a day ≈ one cigarette (Berkeley Earth).
- **Action impact**: actions are applied in a chain. Each is credited with its marginal dose reduction and kept only if it helps, so the per-action figures add up to the plan total. Indoor smoke sources are removed before the home is sealed, because sealing a home that still burns incense traps the smoke inside.
- The same `src/domain` modules run on the server and, unchanged, in the browser (served at `/shared`), so the indoor lab and the plan always agree.

Emission and breathing constants are central values from the literature. They are for comparing choices, not a replacement for a sensor. Each one is documented in `src/domain/exposure.js`.

## Community reports: how they work

1. The reporter picks a category and describes the source. Coordinates are rounded to about 100 m before storage.
2. Rule-based triage runs first (category guessing, severity boosted when the air is already very poor, authority routing). If a report of the same kind is open within 300 m from the last 6 hours, the new submission becomes a **confirmation** instead. No AI call is spent on it.
3. Otherwise Gemini triages the report with a JSON schema (category, severity 1–5, authority, summary, letter). The output is validated, and the rule result is the fallback.
4. Each person can confirm a report only once. Only a salted hash of the IP is stored.
5. Moderators send `PATCH /api/complaints/:id` with `Authorization: Bearer $ADMIN_TOKEN`. The token is compared in constant time, and moderation is off when no token is set.

Storage is pluggable: in-memory by default, or **Firestore** (`COMPLAINTS_STORE=firestore`) for durable reports shared across Cloud Run instances. Nearby queries use an indexed ~11 km grid-cell key, so they need no composite index.

## Run locally

```bash
npm install
cp .env.example .env        # add GEMINI_API_KEY (optional)
npm run dev                 # http://localhost:8080
```

Without a key the app still works fully. Plans are calculated and explained by rules instead of Gemini.

```bash
npm test                    # 96 unit + HTTP integration tests (node:test)
npm run test:coverage       # ~99% line coverage
npm run lint                # ESLint flat config
```

## Deploy to Google Cloud Run

**With Vertex AI** (recommended: no API key; uses the service account):

```bash
gcloud services enable run.googleapis.com aiplatform.googleapis.com cloudbuild.googleapis.com
gcloud run deploy urban-air-quality-assistant \
  --source . --region asia-south1 --allow-unauthenticated \
  --set-env-vars GOOGLE_GENAI_USE_VERTEXAI=true,GOOGLE_CLOUD_PROJECT=$(gcloud config get-value project),GOOGLE_CLOUD_LOCATION=us-central1
```

Give the Cloud Run service account the **Vertex AI User** role.

**Durable community reports with Firestore** (create a Firestore database in Native mode first):

```bash
gcloud run services update urban-air-quality-assistant --region asia-south1 \
  --update-env-vars COMPLAINTS_STORE=firestore,COMPLAINT_SALT=$(openssl rand -hex 16) \
  --update-secrets ADMIN_TOKEN=uaqa-admin-token:latest
```

Give the service account the **Cloud Datastore User** role.

**With a Gemini API key**, kept in Secret Manager:

```bash
printf '%s' "YOUR_KEY" | gcloud secrets create gemini-api-key --data-file=-
gcloud run deploy urban-air-quality-assistant \
  --source . --region asia-south1 --allow-unauthenticated \
  --set-secrets GEMINI_API_KEY=gemini-api-key:latest
```

## Engineering notes

**Structure.** `domain/` holds pure functions with no I/O (AQI, exposure physics, windows and outlook, planner, activity planner, complaints). `services/` holds the upstream API, AI, complaint workflow and store adapters. `routes/` handles HTTP and validation. `app.js` wires everything through dependency injection, so tests run the real HTTP stack against fake upstreams.

**Security.**

- Strict CSP (`script-src 'self'`, no inline code), Helmet headers, `Permissions-Policy` allowing only geolocation, and `x-powered-by` off.
- Every input is validated with Zod (bounds, enums, character allow-lists). JSON bodies are capped at 16 KB.
- Per-IP rate limits, with a tighter one on AI endpoints.
- Pollution data is always fetched on the server and never trusted from the client.
- The model gets numeric context only. User questions are stripped of delimiter characters and wrapped in tags the system prompt treats as data, and model JSON is schema-validated (unknown action IDs are rejected).
- The UI renders all dynamic text with `textContent`. There is no `innerHTML` anywhere.
- Errors return safe messages, and details go only to structured logs. Logs never contain user text or precise locations.
- Coordinates are rounded to about 1 km before leaving the server. The container runs as a non-root user.

**Efficiency.**

- An LRU + TTL cache with in-flight de-duplication covers air data, geocoding and AI responses (identical contexts reuse one Gemini call).
- The sliding-window search is O(n).
- gzip compression and cache headers are on. The frontend has no framework and no build step, about 30 KB of JS once gzipped.
- Slider updates are coalesced per animation frame, and search is debounced and abortable.

**Accessibility.**

- Semantic landmarks, a skip link, and an ARIA 1.2 combobox with full keyboard support.
- Live regions for results and chat, and focus moved to new content.
- The forecast chart has a text caption and a data-table alternative. Every colour code also carries a text label.
- 44 px touch targets, visible focus, light and dark themes, `prefers-reduced-motion`, `forced-colors`, and a print stylesheet.

**Testing.** `node:test` with no extra framework.

- Unit tests cover AQI breakpoints, the exposure physics, the window finder and outlook, the planner, the activity planner, complaint triage, de-duplication and statistics, the cache and AI fallbacks.
- Both complaint stores (memory, and Firestore against an in-memory fake) run the same contract tests.
- HTTP integration tests cover validation, security headers, caching, upstream outages, malformed JSON, prompt-injection delimiters, duplicate merging, one confirmation per person, and moderator auth.
- The whole UI was also walked through end to end in Chrome (desktop and mobile) for every view, with no console errors.

## Data and credits

Air quality: [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api) (Copernicus CAMS). Geocoding: Open-Meteo. AI: Google Gemini via `@google/genai`. Index breakpoints: CPCB NAQI and US EPA AQI (2024 PM2.5 update). Guidelines: WHO 2021.

This is not medical advice. Get urgent help for chest pain, severe breathlessness or confusion.
