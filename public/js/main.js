import { healthAdvice } from '/shared/aqi.js';
import { api } from './api.js';
import { $, $$, debounce } from './dom.js';
import { storage } from './storage.js';
import { initRouter } from './router.js';
import { alertText, downloadCalendarEvent, shareText, toast } from './share.js';
import { initPlaceSearch } from './components/placeSearch.js';
import { renderAirPanel } from './components/airPanel.js';
import { initProfileForm } from './components/profileForm.js';
import { createPlanView, renderBrief } from './components/planView.js';
import { initIndoorLab } from './components/indoorLab.js';
import { initChat } from './components/chat.js';
import { initActivityPlanner } from './components/activityPlanner.js';
import { initCommunity } from './components/community.js';
import { createSavedPlaces } from './components/savedPlaces.js';

const state = {
  place: null,
  air: null,
  standard: storage.get('standard', 'naqi'),
  route: 'overview',
};

const planView = createPlanView();
const lab = initIndoorLab($('#lab-form'), { getStandard: () => state.standard });
const activity = initActivityPlanner($('#activity-form'));
const profileForm = initProfileForm($('#profile-form'), {
  onSubmit: ({ profile, language }) => buildPlan(profile, language),
});
const community = initCommunity({
  getPlace: () => state.place,
  getLanguage: () => profileForm.read().language,
  onStats: (stats, radiusKm) => {
    if (radiusKm === 5) $('#kpi-reports').textContent = String(stats.byStatus.open + stats.byStatus.in_review);
  },
});
const saved = createSavedPlaces({
  list: $('#saved-places'),
  onSelect: (place) => loadPlace(place),
  getStandard: () => state.standard,
});

const sensitiveHousehold = () =>
  Object.entries(profileForm.read().profile.household).some(([key, value]) => key !== 'size' && value === true);

function renderAir() {
  if (!state.air) return;
  renderAirPanel(state.air, state.standard, state.place.name);
  const advice = healthAdvice(state.air.level, { sensitive: sensitiveHousehold() });
  $('#advisory').textContent = [advice.general, advice.sensitive].filter(Boolean).join(' ');
}

function updatePlaceBar() {
  $('#appbar-place').hidden = false;
  $('#place-chip').textContent = state.place.name;
  const isSaved = saved.has(state.place);
  const favorite = $('#favorite-btn');
  favorite.setAttribute('aria-pressed', String(isSaved));
  favorite.setAttribute('aria-label', isSaved ? 'Remove from saved places' : 'Save this place');
}

async function buildPlan(profile, language) {
  const message = $('#profile-message');
  const button = $('#plan-btn');
  const plan = $('#plan');
  if (!state.place) {
    message.textContent = 'Choose a location first.';
    return;
  }
  message.textContent = '';
  button.disabled = true;
  button.textContent = 'Working out your plan…';
  plan.setAttribute('aria-busy', 'true');
  try {
    const result = await api.plan({ location: state.place, profile, language });
    planView.render(result);
    renderBrief(result);
    renderAir();
  } catch (error) {
    const details = error.details?.map((detail) => detail.message).join(' ');
    message.textContent = details ? `${error.message} ${details}` : error.message;
    $('#brief').textContent = error.message;
  } finally {
    button.disabled = false;
    button.textContent = 'Rebuild my plan';
    plan.setAttribute('aria-busy', 'false');
  }
}

async function loadPlace(place) {
  const message = $('#search-message');
  document.body.setAttribute('aria-busy', 'true');
  message.textContent = '';
  try {
    state.air = await api.air(place);
    state.place = place;
    storage.set('place', place);
    $('#onboarding').hidden = true;
    $('#dashboard').hidden = false;
    updatePlaceBar();
    renderAir();

    const { profile, language } = profileForm.read();
    lab.seed({ outdoor: state.air.pollutants.pm25, areaM2: profile.home.roomAreaM2, cadr: profile.home.purifierCadr });
    activity.update(state.air.hourly);
    community.load();
    saved.render();
    buildPlan(profile, language);
  } catch (error) {
    message.textContent = error.message;
    toast(error.message);
  } finally {
    document.body.removeAttribute('aria-busy');
  }
}

function initStandardToggle() {
  for (const radio of $$('input[name="standard"]')) {
    radio.checked = radio.value === state.standard;
    radio.addEventListener('change', () => {
      state.standard = radio.value;
      storage.set('standard', state.standard);
      renderAir();
      lab.refresh();
      saved.render();
    });
  }
}

async function showServerFeatures() {
  const badge = $('#ai-status');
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

function initPlaceActions() {
  $('#favorite-btn').addEventListener('click', () => {
    if (!state.place) return;
    const nowSaved = saved.toggle(state.place);
    updatePlaceBar();
    toast(nowSaved ? `${state.place.name} saved.` : `${state.place.name} removed from saved places.`);
  });
  $('#share-btn').addEventListener('click', () => {
    if (!state.air) return;
    shareText(
      'Air quality alert',
      alertText({ placeName: state.place.name, index: state.air.indices[state.standard], air: state.air }),
    );
  });
  $('#calendar-btn').addEventListener('click', () => {
    const best = state.air?.windows?.best;
    if (!best) return toast('No clean-air window in the forecast.');
    downloadCalendarEvent({
      title: 'Clean-air window: ventilate or go out',
      description: `Cleanest air in ${state.place.name} (~${best.meanPm25} µg/m³). Open windows for 10–15 minutes or plan outdoor time now.`,
      startEpoch: best.startEpoch,
      endEpoch: best.endEpoch,
    });
    return toast('Calendar event downloaded.');
  });
  $('#refresh-btn').addEventListener('click', () => state.place && loadPlace(state.place));
}

initStandardToggle();
initPlaceActions();
showServerFeatures();
saved.render();

initRouter({
  onChange: (route) => {
    state.route = route;
    // Charts measure their container, so redraw when a view becomes visible.
    if (route === 'overview') renderAir();
  },
});

initPlaceSearch({
  form: $('#search-form'),
  input: $('#place-input'),
  list: $('#place-results'),
  locateButton: $('#locate-btn'),
  quickPicks: $$('.quick-places .chip'),
  message: $('#search-message'),
  onSelect: loadPlace,
});

initChat({
  form: $('#chat-form'),
  input: $('#chat-input'),
  log: $('#chat-log'),
  suggestions: $('#suggestions'),
  ask: (question) => {
    if (!state.place) return Promise.reject(new Error('Choose a location first, so answers use your local air.'));
    const { profile, language } = profileForm.read();
    return api.ask({ location: state.place, profile, language, question });
  },
});

$('#profile-form').addEventListener('change', renderAir);
addEventListener('resize', debounce(renderAir, 200));

const lastPlace = storage.get('place');
if (lastPlace) loadPlace(lastPlace);
