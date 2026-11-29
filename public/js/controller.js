import { healthAdvice } from '/shared/aqi.js';
import { api, formatApiError } from './api.js';
import { $ } from './dom.js';
import { storage } from './storage.js';
import { alertText, downloadCalendarEvent, shareText, toast } from './share.js';
import { renderAirPanel } from './components/airPanel.js';
import { renderBrief } from './components/planView.js';
import { store } from './state.js';

/**
 * Create the application controller that orchestrates place loading,
 * plan building, air-quality rendering, and place actions.
 * @param {{
 *   planView: { render: (plan: any) => void },
 *   lab: { seed: (opts: any) => void, refresh: () => void },
 *   activity: { update: (hourly: any) => void },
 *   profileForm: { read: () => { profile: import('../../src/types.js').Profile, language: string } },
 *   community: { load: () => void, enableModeration: () => void },
 *   saved: { has: (place: any) => boolean, toggle: (place: any) => boolean, render: () => void },
 * }} deps
 */
export function createController({ planView, lab, activity, profileForm, community, saved }) {
  const sensitiveHousehold = () =>
    Object.entries(profileForm.read().profile.household).some(([key, value]) => key !== 'size' && value === true);

  function renderAir() {
    const { air, standard, place } = store.get();
    if (!air || !place) return;
    renderAirPanel(air, standard, place.name ?? 'Your location');
    const advice = healthAdvice(air.level, { sensitive: sensitiveHousehold() });
    const advisoryEl = $('#advisory');
    if (advisoryEl) advisoryEl.textContent = [advice.general, advice.sensitive].filter(Boolean).join(' ');
  }

  function updatePlaceBar() {
    const { place } = store.get();
    if (!place) return;
    const bar = /** @type {HTMLElement} */ ($('#appbar-place'));
    bar.hidden = false;
    /** @type {HTMLElement} */ ($('#place-chip')).textContent = place.name ?? 'Your location';
    const isSaved = saved.has(place);
    const favorite = /** @type {HTMLElement} */ ($('#favorite-btn'));
    favorite.setAttribute('aria-pressed', String(isSaved));
    favorite.setAttribute('aria-label', isSaved ? 'Remove from saved places' : 'Save this place');
  }

  /**
   * Request and render a personalised exposure-reduction plan.
   * @param {import('../../src/types.js').Profile} profile
   * @param {string} language
   * @returns {Promise<void>}
   */
  async function buildPlan(profile, language) {
    const { place } = store.get();
    const message = /** @type {HTMLElement} */ ($('#profile-message'));
    const button = /** @type {HTMLButtonElement} */ ($('#plan-btn'));
    const planEl = /** @type {HTMLElement} */ ($('#plan'));
    if (!place) {
      message.textContent = 'Choose a location first.';
      return;
    }
    message.textContent = '';
    button.disabled = true;
    button.textContent = 'Working out your plan…';
    planEl.setAttribute('aria-busy', 'true');
    try {
      const result = await api.plan({ location: place, profile, language });
      planView.render(result);
      renderBrief(result);
      renderAir();
    } catch (error) {
      message.textContent = formatApiError(error);
      const brief = $('#brief');
      if (brief) brief.textContent = error instanceof Error ? error.message : 'Unable to build plan.';
    } finally {
      button.disabled = false;
      button.textContent = 'Rebuild my plan';
      planEl.setAttribute('aria-busy', 'false');
    }
  }

  /**
   * Fetch live air quality for a selected place and refresh all panels.
   * @param {import('../../src/types.js').LocationPoint} place
   * @returns {Promise<void>}
   */
  async function loadPlace(place) {
    const message = /** @type {HTMLElement} */ ($('#search-message'));
    document.body.setAttribute('aria-busy', 'true');
    message.textContent = '';
    try {
      const air = await api.air(place);
      store.set({ air, place });
      storage.set('place', place);
      /** @type {HTMLElement} */ ($('#onboarding')).hidden = true;
      /** @type {HTMLElement} */ ($('#dashboard')).hidden = false;
      updatePlaceBar();
      renderAir();

      const { profile, language } = profileForm.read();
      lab.seed({ outdoor: air.pollutants.pm25, areaM2: profile.home.roomAreaM2, cadr: profile.home.purifierCadr });
      activity.update(air.hourly);
      community.load();
      saved.render();
      await buildPlan(profile, language);
    } catch (error) {
      const text = error instanceof Error ? error.message : 'Unable to load air quality.';
      message.textContent = text;
      toast(text);
    } finally {
      document.body.removeAttribute('aria-busy');
    }
  }

  /** Fetch server capabilities (AI enabled, moderation enabled). */
  async function showServerFeatures() {
    const badge = /** @type {HTMLElement} */ ($('#ai-status'));
    try {
      const { aiEnabled, moderation } = await api.meta();
      badge.textContent = aiEnabled ? 'Gemini connected' : 'Offline mode';
      badge.dataset.state = aiEnabled ? 'on' : 'off';
      badge.title = aiEnabled
        ? 'Plans, triage and answers use Google Gemini'
        : 'Everything is calculated without AI explanations';
      if (moderation) community.enableModeration();
    } catch {
      badge.textContent = 'Status unknown';
    }
  }

  function toggleFavorite() {
    const { place } = store.get();
    if (!place) return;
    const nowSaved = saved.toggle(place);
    updatePlaceBar();
    toast(nowSaved ? `${place.name} saved.` : `${place.name} removed from saved places.`);
  }

  function shareCurrentAir() {
    const { air, place, standard } = store.get();
    if (!air || !place) return;
    shareText(
      'Air quality alert',
      alertText({ placeName: place.name ?? 'Your location', index: air.indices[standard], air }),
    );
  }

  function downloadBestWindow() {
    const { air, place } = store.get();
    const best = air?.windows?.best;
    if (!best || !place) return toast('No clean-air window in the forecast.');
    downloadCalendarEvent({
      title: 'Clean-air window: ventilate or go out',
      description: `Cleanest air in ${place.name} (~${best.meanPm25} µg/m³). Open windows for 10–15 minutes or plan outdoor time now.`,
      startEpoch: best.startEpoch,
      endEpoch: best.endEpoch,
    });
    return toast('Calendar event downloaded.');
  }

  return {
    renderAir,
    buildPlan,
    loadPlace,
    showServerFeatures,
    toggleFavorite,
    shareCurrentAir,
    downloadBestWindow,
  };
}
