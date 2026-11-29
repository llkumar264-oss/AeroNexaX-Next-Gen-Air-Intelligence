import { createHash } from 'node:crypto';
import { CACHE_TTL_MS } from '../lib/constants.js';
import { TtlCache } from '../lib/cache.js';
import { COMMUTE_MODES } from '../domain/exposure.js';
import {
  AI_LIMITS,
  LANGUAGES,
  PLAN_SCHEMA,
  planNarrativeSchema,
  SYSTEM_INSTRUCTION,
  TRIAGE_SCHEMA,
  triageSchema,
} from './assistantPrompts.js';

export { LANGUAGES };

/**
 * Compact, number-only facts passed to the model. No raw user free text.
 * @param {{ plan: any, profile: import('../types.js').Profile, placeName: string, language: string }} input
 */
export function buildContext({ plan, profile, placeName, language }) {
  const { air } = plan;
  const members = Object.entries(profile.household)
    .filter(([key, value]) => key !== 'size' && value === true)
    .map(([key]) => key);

  return {
    language: LANGUAGES[/** @type {keyof typeof LANGUAGES} */ (language)] ?? LANGUAGES.en,
    place: placeName,
    air: {
      pm25NowUgM3: air.pm25Now,
      pm25Next24hMeanUgM3: air.mean24h,
      indiaNaqi: air.naqi && `${air.naqi.value} (${air.naqi.label})`,
      usAqi: air.us && `${air.us.value} (${air.us.label})`,
      cleanestWindow: air.windows && `${air.windows.best.start}-${air.windows.best.end}`,
      worstWindow: air.windows && `${air.windows.worst.start}-${air.windows.worst.end}`,
    },
    household: {
      people: profile.household.size,
      sensitiveMembers: members,
      commute: `${COMMUTE_MODES[/** @type {keyof typeof COMMUTE_MODES} */ (profile.commute.mode)].label}, ${profile.commute.distanceKm} km each way, ${profile.commute.daysPerWeek} days/week`,
      outdoorExerciseMinutes: profile.lifestyle.exerciseMinutes,
    },
    exposure: {
      indoorPm25TodayUgM3: plan.baseline.indoorPm25,
      cigarettesPerDayNow: plan.baseline.cigarettesPerDay,
      cigarettesPerDayWithPlan: plan.improved.cigarettesPerDay,
      exposureReductionPct: plan.totals.exposureReductionPct,
      co2AvoidedKgPerWeek: plan.totals.co2KgPerWeek,
    },
    actions: plan.actions
      .slice(0, AI_LIMITS.maxContextActions)
      .map((/** @type {{ id: string, title: string, impact: unknown }} */ { id, title, impact }) => ({
        id,
        title,
        impact,
      })),
  };
}

/**
 * Rule-based narrative used when Gemini is not configured or fails.
 * @param {any} plan
 */
export function fallbackNarrative(plan) {
  const { air, totals, baseline, improved } = plan;
  const label = air.naqi?.label ?? air.us?.label ?? 'Unknown';
  const reduction =
    totals.exposureReductionPct > 0
      ? `These steps can cut your daily PM2.5 dose by about ${totals.exposureReductionPct}%, from roughly ${baseline.cigarettesPerDay} to ${improved.cigarettesPerDay} cigarettes’ worth a day.`
      : 'Your home is already well set up. Keep timing your outdoor hours to the cleanest windows.';
  return {
    headline: `Air today: ${label}. Here is your plan to breathe cleaner.`,
    summary: `PM2.5 over the next 24 hours averages about ${air.mean24h} µg/m³. ${reduction}`,
    tips: [],
    caution: plan.advisory.sensitive ?? '',
    source: 'rules',
  };
}

const hashKey = (/** @type {unknown[]} */ ...parts) =>
  createHash('sha256').update(JSON.stringify(parts)).digest('hex');

/**
 * Strip control and markup characters so user text cannot close or open prompt delimiters.
 * @param {string} question
 * @returns {string}
 */
export const sanitizeQuestion = (question) =>
  question
    .replace(/\p{Cc}/gu, ' ')
    .replace(/[<>{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * @param {{ models: { generateContent: (args: any) => Promise<{ text?: string }> } }} client
 * @param {string} model
 * @param {number} timeoutMs
 */
function makeGenerator(client, model, timeoutMs) {
  /**
   * @param {string} contents
   * @param {Record<string, unknown>} config
   * @returns {Promise<string>}
   */
  return async (contents, config) => {
    const response = await client.models.generateContent({
      model,
      contents,
      config: { systemInstruction: SYSTEM_INSTRUCTION, abortSignal: AbortSignal.timeout(timeoutMs), ...config },
    });
    return response.text ?? '';
  };
}

/**
 * @param {TtlCache} cache
 * @param {((contents: string, config: Record<string, unknown>) => Promise<string>) | null} generate
 * @param {import('../types.js').Logger} logger
 */
function makePlanExplainer(cache, generate, logger) {
  /** @param {{ plan: any, profile: import('../types.js').Profile, placeName: string, language: string }} input */
  return async (input) => {
    const fallback = fallbackNarrative(input.plan);
    if (!generate) return fallback;
    const context = buildContext(input);
    try {
      return await cache.getOrCompute(hashKey('plan', context), async () => {
        const prompt = `CONTEXT:\n${JSON.stringify(context)}\n\nWrite the plan narrative. In "tips", pick up to six action ids from CONTEXT.actions, most important first, and say why each matters for this household.`;
        const text = await generate(prompt, {
          temperature: AI_LIMITS.planTemperature,
          maxOutputTokens: AI_LIMITS.planMaxTokens,
          thinkingConfig: { thinkingBudget: 0 },
          responseMimeType: 'application/json',
          responseJsonSchema: PLAN_SCHEMA,
        });
        return { ...planNarrativeSchema.parse(JSON.parse(text)), source: 'gemini' };
      });
    } catch (error) {
      logger.warn('ai.plan.fallback', { reason: error instanceof Error ? error.name : 'Error' });
      return fallback;
    }
  };
}

/**
 * @param {TtlCache} cache
 * @param {((contents: string, config: Record<string, unknown>) => Promise<string>) | null} generate
 * @param {import('../types.js').Logger} logger
 */
function makeQuestionAnswerer(cache, generate, logger) {
  /** @param {{ question: string, plan: any, profile: import('../types.js').Profile, placeName: string, language: string }} input */
  return async ({ question, ...input }) => {
    if (!generate) {
      return {
        answer:
          'The AI assistant is not configured on this server. Your plan above is still fully calculated from live data.',
        source: 'rules',
      };
    }
    const context = buildContext(input);
    const cleanQuestion = sanitizeQuestion(question);
    try {
      return await cache.getOrCompute(hashKey('ask', context, cleanQuestion), async () => {
        const prompt = `CONTEXT:\n${JSON.stringify(context)}\n\n<question>${cleanQuestion}</question>\n\nAnswer in at most 150 words. Use short paragraphs or "- " bullet lines. No markdown headings.`;
        const text = await generate(prompt, {
          temperature: AI_LIMITS.askTemperature,
          maxOutputTokens: AI_LIMITS.askMaxTokens,
          thinkingConfig: { thinkingBudget: 0 },
        });
        if (!text.trim()) throw new Error('Empty model response');
        return { answer: text.trim(), source: 'gemini' };
      });
    } catch (error) {
      logger.warn('ai.ask.failed', { reason: error instanceof Error ? error.name : 'Error' });
      return { answer: 'I could not reach the AI service just now. Please try again in a moment.', source: 'error' };
    }
  };
}

/**
 * @param {((contents: string, config: Record<string, unknown>) => Promise<string>) | null} generate
 * @param {import('../types.js').Logger} logger
 */
function makeComplaintTriager(generate, logger) {
  /** @param {{ report: any, air: { pm25?: number | null, airLabel?: string | null }, date: string, language: string, fallback: any }} input */
  return async ({ report, air, date, language, fallback }) => {
    if (!generate) return fallback;
    const context = {
      language: LANGUAGES[/** @type {keyof typeof LANGUAGES} */ (language)] ?? LANGUAGES.en,
      place: report.placeName,
      date,
      air: { pm25UgM3: air.pm25 ?? null, rating: air.airLabel ?? null },
      reporterCategory: report.category,
      reporterSeverity: report.userSeverity ?? null,
      ruleSuggestion: { category: fallback.category, severity: fallback.severity, authority: fallback.authority },
    };
    try {
      const prompt = `CONTEXT:\n${JSON.stringify(context)}\n\n<report>${sanitizeQuestion(report.description)}</report>\n\nTriage this community air-pollution report. Write "summary" in English and "letter" in the requested language.`;
      const text = await generate(prompt, {
        temperature: AI_LIMITS.triageTemperature,
        maxOutputTokens: AI_LIMITS.triageMaxTokens,
        thinkingConfig: { thinkingBudget: 0 },
        responseMimeType: 'application/json',
        responseJsonSchema: TRIAGE_SCHEMA,
      });
      return { ...triageSchema.parse(JSON.parse(text)), triageSource: 'gemini' };
    } catch (error) {
      logger.warn('ai.triage.fallback', { reason: error instanceof Error ? error.name : 'Error' });
      return fallback;
    }
  };
}

/**
 * @param {{
 *   client: { models: { generateContent: (args: any) => Promise<{ text?: string }> } } | null,
 *   model: string,
 *   timeoutMs: number,
 *   logger: import('../types.js').Logger,
 *   cacheTtlMs?: number,
 * }} deps
 */
export function createAssistant({ client, model, timeoutMs, logger, cacheTtlMs = CACHE_TTL_MS.ai }) {
  const cache = new TtlCache({ ttlMs: cacheTtlMs, maxEntries: AI_LIMITS.cacheMaxEntries });
  const generate = client ? makeGenerator(client, model, timeoutMs) : null;
  return {
    enabled: Boolean(client),
    explainPlan: makePlanExplainer(cache, generate, logger),
    answer: makeQuestionAnswerer(cache, generate, logger),
    triageComplaint: makeComplaintTriager(generate, logger),
  };
}

/**
 * Build the Gemini client from config: Vertex AI on Cloud Run (no key, uses
 * the service account), or a Gemini API key. Returns null when neither is set.
 * @param {import('../types.js').Config['gemini']} geminiConfig
 */
export async function createGeminiClient(geminiConfig) {
  const { apiKey, useVertex, project, location } = geminiConfig;
  if (!apiKey && !(useVertex && project)) return null;
  const { GoogleGenAI } = await import('@google/genai');
  return useVertex ? new GoogleGenAI({ vertexai: true, project, location }) : new GoogleGenAI({ apiKey });
}
