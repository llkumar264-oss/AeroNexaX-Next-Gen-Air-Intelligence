import { api } from './api.js';
import { $, $$, debounce } from './dom.js';
import { storage } from './storage.js';
import { initRouter } from './router.js';
import { initPlaceSearch } from './components/placeSearch.js';
import { initProfileForm } from './components/profileForm.js';
import { createPlanView } from './components/planView.js';
import { initIndoorLab } from './components/indoorLab.js';
import { initChat } from './components/chat.js';
import { initActivityPlanner } from './components/activityPlanner.js';
import { initCommunity } from './components/community.js';
import { createSavedPlaces } from './components/savedPlaces.js';
import { createController } from './controller.js';
import { store } from './state.js';

const planView = createPlanView();
const lab = initIndoorLab($('#lab-form'), { getStandard: () => store.get().standard });
const activity = initActivityPlanner($('#activity-form'));

const profileForm = initProfileForm($('#profile-form'), {
  onSubmit: ({ profile, language }) => controller.buildPlan(profile, language),
});

const COMMUNITY_KPI_RADIUS_KM = 5;
const RESIZE_DEBOUNCE_MS = 200;

const community = initCommunity({
  getPlace: () => store.get().place,
  getLanguage: () => profileForm.read().language,
  onStats: (stats, radiusKm) => {
    const kpiReports = $('#kpi-reports');
    if (radiusKm === COMMUNITY_KPI_RADIUS_KM && kpiReports) {
      kpiReports.textContent = String(stats.byStatus.open + stats.byStatus.in_review);
    }
  },
});

const saved = createSavedPlaces({
  list: $('#saved-places'),
  onSelect: (place) => controller.loadPlace(place),
  getStandard: () => store.get().standard,
});

const controller = createController({ planView, lab, activity, profileForm, community, saved });

for (const radio of /** @type {HTMLInputElement[]} */ ($$('input[name="standard"]'))) {
  radio.checked = radio.value === store.get().standard;
  radio.addEventListener('change', () => {
    const standard = /** @type {'naqi' | 'us'} */ (radio.value);
    store.set({ standard });
    storage.set('standard', standard);
    controller.renderAir();
    lab.refresh();
    saved.render();
  });
}

$('#favorite-btn')?.addEventListener('click', () => controller.toggleFavorite());
$('#share-btn')?.addEventListener('click', () => controller.shareCurrentAir());
$('#calendar-btn')?.addEventListener('click', () => controller.downloadBestWindow());
$('#refresh-btn')?.addEventListener('click', () => {
  const { place } = store.get();
  if (place) controller.loadPlace(place);
});

controller.showServerFeatures();
saved.render();

initRouter({
  onChange: (route) => {
    store.set({ route });
    // Charts measure their container, so redraw when a view becomes visible.
    if (route === 'overview') controller.renderAir();
  },
});

initPlaceSearch({
  form: $('#search-form'),
  input: $('#place-input'),
  list: $('#place-results'),
  locateButton: $('#locate-btn'),
  quickPicks: $$('.quick-places .chip'),
  message: $('#search-message'),
  onSelect: (place) => controller.loadPlace(place),
});

initChat({
  form: $('#chat-form'),
  input: $('#chat-input'),
  log: $('#chat-log'),
  suggestions: $('#suggestions'),
  getLanguage: () => profileForm.read().language,
  ask: (question) => {
    const { place } = store.get();
    if (!place) return Promise.reject(new Error('Choose a location first, so answers use your local air.'));
    const { profile, language } = profileForm.read();
    return api.ask({ location: place, profile, language, question });
  },
});

document.documentElement.lang = profileForm.read().language || 'en';
$('#profile-form')?.addEventListener('change', () => {
  document.documentElement.lang = profileForm.read().language || 'en';
  controller.renderAir();
});
addEventListener(
  'resize',
  debounce(() => controller.renderAir(), RESIZE_DEBOUNCE_MS),
);

const lastPlace = storage.get('place');
if (lastPlace) controller.loadPlace(lastPlace);
