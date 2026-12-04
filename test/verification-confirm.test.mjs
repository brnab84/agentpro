import test from 'node:test';
import assert from 'node:assert/strict';
import { needsConfirmOverride } from '../src/modules/verification/verification.score.js';

// Política PURA de confirmación: ¿se exige override con motivo para confirmar la visita?

test('override: sin blockBelowMin nunca exige override', () => {
  assert.equal(needsConfirmOverride({ blockBelowMin: false, minScore: 40, trustScore: 10 }), false);
  assert.equal(needsConfirmOverride({ blockBelowMin: false, minScore: 40, trustScore: 0 }), false);
});

test('override: con blockBelowMin y score bajo el mínimo → true', () => {
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: 39 }), true);
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: 0 }), true);
});

test('override: con blockBelowMin y score en o sobre el mínimo → false', () => {
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: 40 }), false);
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: 75 }), false);
});

test('override: sin score (null/undefined) nunca bloquea aunque blockBelowMin esté activo', () => {
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: null }), false);
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40, trustScore: undefined }), false);
  assert.equal(needsConfirmOverride({ blockBelowMin: true, minScore: 40 }), false);
});

test('override: minScore no numérico usa el default 40', () => {
  assert.equal(needsConfirmOverride({ blockBelowMin: true, trustScore: 39 }), true);
  assert.equal(needsConfirmOverride({ blockBelowMin: true, trustScore: 40 }), false);
});

test('override: sin argumentos no rompe y devuelve false', () => {
  assert.equal(needsConfirmOverride(), false);
  assert.equal(needsConfirmOverride({}), false);
});
