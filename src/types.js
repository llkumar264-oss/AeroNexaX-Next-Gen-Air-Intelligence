/**
 * Shared JSDoc type definitions for server, domain, and browser modules.
 * This file contains only type declarations and has no runtime side effects.
 */

/**
 * @typedef {'closed' | 'sealed' | 'leaky' | 'open'} VentilationLevel
 */

/**
 * @typedef {'walk' | 'cycle' | 'two_wheeler' | 'bus' | 'metro' | 'car_ac' | 'car_open'} CommuteMode
 */

/**
 * @typedef {Object} HouseholdProfile
 * @property {number} size
 * @property {boolean} children
 * @property {boolean} elderly
 * @property {boolean} pregnant
 * @property {boolean} respiratory
 * @property {boolean} heart
 */

/**
 * @typedef {Object} CommuteProfile
 * @property {CommuteMode} mode
 * @property {number} distanceKm
 * @property {number} daysPerWeek
 */

/**
 * @typedef {Object} HomeProfile
 * @property {number} roomAreaM2
 * @property {'closed' | 'sealed' | 'leaky'} ventilation
 * @property {number} purifierCadr
 * @property {'lpg' | 'induction' | 'biomass'} cookingFuel
 * @property {boolean} kitchenExhaust
 * @property {'none' | 'electric' | 'brazier'} heating
 * @property {boolean} incense
 * @property {boolean} smokingIndoors
 */

/**
 * @typedef {Object} LifestyleProfile
 * @property {number} exerciseMinutes
 * @property {number} errandHours
 */

/**
 * @typedef {Object} Profile
 * @property {HouseholdProfile} household
 * @property {CommuteProfile} commute
 * @property {HomeProfile} home
 * @property {LifestyleProfile} lifestyle
 */

/**
 * @typedef {Object} LocationPoint
 * @property {number} lat
 * @property {number} lon
 * @property {string} [name]
 */

/**
 * @typedef {Object} HourlyReading
 * @property {string} time
 * @property {number | null} pm25
 * @property {number | null} [pm10]
 * @property {number | null} [no2]
 * @property {number | null} [o3]
 * @property {number | null} [so2]
 * @property {number | null} [co]
 */

/**
 * @typedef {Object} AqiReading
 * @property {number} value
 * @property {string} label
 * @property {number} level
 * @property {string} [dominant]
 * @property {string} [standard]
 */

/**
 * @typedef {Object} WindowSlot
 * @property {string} start
 * @property {string} end
 * @property {number} meanPm25
 * @property {number} minPm25
 * @property {number} hours
 */

/**
 * @typedef {Object} AirWindows
 * @property {WindowSlot} best
 * @property {WindowSlot} worst
 * @property {number} deltaPm25
 */

/**
 * @typedef {Object} Conditions
 * @property {number | null} pm25
 * @property {number | null} [pm10]
 * @property {number | null} [no2]
 * @property {number | null} [o3]
 * @property {number | null} [so2]
 * @property {number | null} [co]
 * @property {string} [observedAt]
 * @property {HourlyReading[]} [hourly]
 */

/**
 * @typedef {Object} AirSummary
 * @property {number | null} pm25Now
 * @property {number} mean24h
 * @property {AqiReading | null} naqi
 * @property {AqiReading | null} us
 * @property {AirWindows | null} windows
 */

/**
 * @typedef {Object} ScenarioResult
 * @property {number} indoorPm25
 * @property {number} dailyUg
 * @property {number} cigarettesPerDay
 * @property {number} [co2KgPerWeek]
 */

/**
 * @typedef {Object} PlanAction
 * @property {string} id
 * @property {string} category
 * @property {string} title
 * @property {string} summary
 * @property {string} impact
 * @property {number} doseReductionPct
 * @property {number} [co2KgPerWeek]
 * @property {string} [costHint]
 */

/**
 * @typedef {Object} Plan
 * @property {AirSummary} air
 * @property {ScenarioResult} baseline
 * @property {ScenarioResult} improved
 * @property {{ exposureReductionPct: number, co2KgPerWeek: number, savedUgPerDay: number }} totals
 * @property {PlanAction[]} actions
 * @property {Array<{ time: string, label: string, detail: string }>} schedule
 * @property {{ sensitive: string, medicine: string | null }} advisory
 * @property {{ source: string, headline?: string, summary?: string, tips?: Array<{ actionId: string, why: string }>, caution?: string }} [narrative]
 */

/**
 * @typedef {'open' | 'in_review' | 'resolved'} ComplaintStatus
 */

/**
 * @typedef {Object} Complaint
 * @property {string} id
 * @property {string} category
 * @property {string} placeName
 * @property {number} lat
 * @property {number} lon
 * @property {number} severity
 * @property {string} summary
 * @property {string} authority
 * @property {string} letter
 * @property {ComplaintStatus} status
 * @property {number} confirmations
 * @property {string} createdAt
 * @property {string} [triageSource]
 * @property {string} [statusNote]
 */

/**
 * @typedef {Object} Config
 * @property {number} port
 * @property {string} nodeEnv
 * @property {string} logLevel
 * @property {{ apiKey: string, useVertex: boolean, project: string, location: string, model: string, timeoutMs: number }} gemini
 * @property {{ airQualityUrl: string, geocodingUrl: string, timeoutMs: number }} upstream
 * @property {{ store: 'memory' | 'firestore', collection: string, databaseId: string, projectId: string, salt: string, hasExplicitSalt: boolean, adminToken: string }} complaints
 * @property {{ windowMs: number, apiPerWindow: number, aiPerWindow: number, reportsPerTenMinutes: number }} rateLimit
 */

/**
 * @typedef {Object} Logger
 * @property {(event: string, fields?: Record<string, unknown>) => void} debug
 * @property {(event: string, fields?: Record<string, unknown>) => void} info
 * @property {(event: string, fields?: Record<string, unknown>) => void} warn
 * @property {(event: string, fields?: Record<string, unknown>) => void} error
 */

export {};
