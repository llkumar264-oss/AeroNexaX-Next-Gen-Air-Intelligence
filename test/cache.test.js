import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { TtlCache } from '../src/lib/cache.js';

describe('TtlCache', () => {
  it('expires entries after the TTL', () => {
    let clock = 0;
    const cache = new TtlCache({ ttlMs: 100, now: () => clock });
    cache.set('a', 1);
    clock = 99;
    assert.equal(cache.get('a'), 1);
    clock = 100;
    assert.equal(cache.get('a'), undefined);
  });

  it('evicts the least recently used entry', () => {
    const cache = new TtlCache({ ttlMs: 1000, maxEntries: 2 });
    cache.set('a', 1);
    cache.set('b', 2);
    cache.get('a');
    cache.set('c', 3);
    assert.equal(cache.get('b'), undefined);
    assert.equal(cache.get('a'), 1);
    assert.equal(cache.size, 2);
  });

  it('shares one in-flight computation between concurrent callers', async () => {
    const cache = new TtlCache({ ttlMs: 1000 });
    let calls = 0;
    const compute = () => {
      calls += 1;
      return Promise.resolve('value');
    };
    const results = await Promise.all([cache.getOrCompute('k', compute), cache.getOrCompute('k', compute)]);
    assert.deepEqual(results, ['value', 'value']);
    assert.equal(calls, 1);
  });

  it('does not cache failures', async () => {
    const cache = new TtlCache({ ttlMs: 1000 });
    await assert.rejects(cache.getOrCompute('k', () => Promise.reject(new Error('boom'))));
    assert.equal(await cache.getOrCompute('k', () => Promise.resolve('ok')), 'ok');
  });
});
