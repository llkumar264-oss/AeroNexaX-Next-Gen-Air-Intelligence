import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  bearingDeg,
  cellKey,
  draftLetter,
  findDuplicate,
  guessCategory,
  haversineKm,
  neighbourCells,
  summarizeReports,
  triageByRules,
} from '../src/domain/complaints.js';

const now = Date.parse('2026-11-26T12:00:00Z');
const report = (overrides = {}) => ({
  id: 'r1',
  category: 'garbage_burning',
  status: 'open',
  lat: 28.61,
  lon: 77.21,
  confirmations: 1,
  createdAt: new Date(now - 3_600_000).toISOString(),
  ...overrides,
});

describe('geometry', () => {
  it('measures distance and bearing', () => {
    const delhi = { lat: 28.6139, lon: 77.209 };
    const noida = { lat: 28.5355, lon: 77.391 };
    assert.ok(Math.abs(haversineKm(delhi, noida) - 19.8) < 0.5);
    assert.ok(Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: 1, lon: 0 })) < 1e-9);
    assert.ok(Math.abs(bearingDeg({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 90) < 1e-9);
  });

  it('indexes points into a 3×3 neighbourhood of cells', () => {
    const cells = neighbourCells(28.61, 77.21);
    assert.equal(cells.length, 9);
    assert.ok(cells.includes(cellKey(28.61, 77.21)));
    assert.ok(cells.includes(cellKey(28.69, 77.29)));
  });
});

describe('triage', () => {
  it('guesses a category from the description', () => {
    assert.equal(guessCategory('Someone is burning plastic and leaves'), 'garbage_burning');
    assert.equal(guessCategory('Black smoke from a diesel truck'), 'vehicle_smoke');
    assert.equal(guessCategory('Something smells odd'), 'other');
  });

  it('raises severity when the air is already very poor', () => {
    const base = { category: 'road_dust', description: 'Dusty unpaved road', placeName: 'Saket' };
    assert.equal(triageByRules(base, { level: 1, date: '2026-11-26' }).severity, 2);
    assert.equal(triageByRules(base, { level: 5, date: '2026-11-26' }).severity, 3);
  });

  it('routes to the right authority and drafts a letter', () => {
    const result = triageByRules(
      { category: 'other', description: 'Kiln chimney smoke all night from the factory', placeName: 'Bawana' },
      { level: 4, airLabel: 'Very poor', date: '2026-11-26' },
    );
    assert.equal(result.category, 'industrial');
    assert.match(result.authority, /pollution control board/i);
    assert.match(result.letter, /Very poor/);
    assert.equal(result.triageSource, 'rules');
  });

  it('writes letters without personal details', () => {
    const letter = draftLetter({ category: 'generator', description: 'DG set running', placeName: 'X', date: 'today' });
    assert.match(letter, /A concerned resident/);
  });
});

describe('findDuplicate', () => {
  it('matches the same category nearby and recent', () => {
    const list = [report()];
    assert.equal(findDuplicate(list, { category: 'garbage_burning', lat: 28.611, lon: 77.211 }, { now }).id, 'r1');
  });

  it('ignores other categories, far reports, old reports and resolved ones', () => {
    const candidate = { category: 'garbage_burning', lat: 28.611, lon: 77.211 };
    assert.equal(findDuplicate([report({ category: 'road_dust' })], candidate, { now }), null);
    assert.equal(findDuplicate([report({ lat: 28.7 })], candidate, { now }), null);
    assert.equal(findDuplicate([report({ createdAt: '2026-11-20T00:00:00Z' })], candidate, { now }), null);
    assert.equal(findDuplicate([report({ status: 'resolved' })], candidate, { now }), null);
  });
});

describe('summarizeReports', () => {
  it('builds dashboard statistics', () => {
    const stats = summarizeReports(
      [
        report(),
        report({ id: 'r2', confirmations: 4 }),
        report({ id: 'r3', category: 'vehicle_smoke', status: 'resolved', lat: 28.65 }),
      ],
      { now },
    );
    assert.equal(stats.total, 3);
    assert.deepEqual(stats.byStatus, { open: 2, in_review: 0, resolved: 1 });
    assert.equal(stats.resolvedShare, 33);
    assert.equal(stats.byCategory[0].id, 'garbage_burning');
    assert.equal(stats.last7Days.at(-1)?.count, 3);
    assert.equal(stats.hotspots[0].confirmations, 5);
    assert.equal(stats.hotspots[0].topCategory, 'garbage_burning');
  });

  it('handles an empty area', () => {
    const stats = summarizeReports([], { now });
    assert.equal(stats.total, 0);
    assert.equal(stats.hotspots.length, 0);
    assert.equal(stats.last7Days.length, 7);
  });
});
