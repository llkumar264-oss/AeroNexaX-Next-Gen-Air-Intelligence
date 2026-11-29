import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeConditions } from '../src/services/airQuality.js';
import { createGeocodingService } from '../src/services/geocoding.js';

test('normalizeConditions handles missing and non-finite fields', () => {
  const result = normalizeConditions({
    latitude: 28.6,
    longitude: 77.2,
    current: { pm2_5: Number.NaN, pm10: 40 },
    hourly: { time: ['2026-01-01T00:00'], pm2_5: [null] },
  });
  assert.equal(result.timezone, 'UTC');
  assert.equal(result.observedAt, null);
  assert.equal(result.pollutants.pm25, null);
  assert.equal(result.pollutants.pm10, 40);
  assert.equal(result.hourly.length, 1);
  assert.equal(result.hourly[0].pm25, null);
  assert.equal(result.hourly[0].pm10, null);
});

test('normalizeConditions handles empty payload', () => {
  const result = normalizeConditions({ latitude: 0, longitude: 0 });
  assert.deepEqual(result.hourly, []);
  assert.equal(result.pollutants.pm25, null);
});

test('createGeocodingService handles empty results and missing region fields', async () => {
  const empty = createGeocodingService({
    baseUrl: 'https://geo.example/search',
    fetchJson: () => Promise.resolve({}),
  });
  assert.deepEqual(await empty.search('Nowhere'), []);

  const partial = createGeocodingService({
    baseUrl: 'https://geo.example/search',
    fetchJson: () =>
      Promise.resolve({
        results: [{ id: 7, name: 'Island', latitude: 1.2, longitude: 3.4 }],
      }),
  });
  const places = await partial.search('Island');
  assert.equal(places[0].region, '');
});
