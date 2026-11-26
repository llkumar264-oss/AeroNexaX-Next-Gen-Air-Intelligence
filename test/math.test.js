import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { clamp, round } from '../src/domain/math.js';

describe('math helpers', () => {
  it('rounds to the requested number of decimal places', () => {
    assert.equal(round(12.345), 12);
    assert.equal(round(12.345, 1), 12.3);
    assert.equal(round(12.345, 2), 12.35);
    assert.equal(round(28.6139, 3), 28.614);
  });

  it('clamps numbers within inclusive bounds', () => {
    assert.equal(clamp(0, 1, 5), 1);
    assert.equal(clamp(3, 1, 5), 3);
    assert.equal(clamp(9, 1, 5), 5);
  });
});
