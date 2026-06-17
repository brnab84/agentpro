import test from 'node:test';
import assert from 'node:assert/strict';
import { matchProperties } from '../src/modules/ai/matching.service.js';

// Regression: match score must be 0-100 (was being double-multiplied → 7300%).
test('matchProperties scores stay within 0..100', () => {
  const lead = { budget: 100000, intent: 'casa en palermo' };
  const props = [
    { status: 'available', price: 90000,  zone: 'Palermo',  type: 'house' },
    { status: 'available', price: 500000, zone: 'Nordelta', type: 'land'  },
    { status: 'available', price: 99000,  zone: 'Palermo',  type: 'house' },
  ];
  const res = matchProperties(lead, props, 5);
  assert.ok(res.length > 0, 'returns matches');
  for (const r of res) {
    assert.ok(Number.isFinite(r.matchScore), 'score is a number');
    assert.ok(r.matchScore >= 0 && r.matchScore <= 100, `score ${r.matchScore} within 0..100`);
  }
});

test('matchProperties ignores non-available properties', () => {
  const res = matchProperties({ budget: 1000 }, [{ status: 'sold', price: 1 }], 5);
  assert.equal(res.length, 0);
});
