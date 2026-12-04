import test from 'node:test';
import assert from 'node:assert/strict';
import { computeScore, levelFor, BASE_SCORE } from '../src/modules/verification/verification.score.js';

test('score: sin señales devuelve la base', () => {
  const r = computeScore([]);
  assert.equal(r.score, BASE_SCORE);
  assert.equal(r.level, 'yellow'); // 70 → yellow
  assert.equal(r.degraded, false);
});

test('score: caso green (>=75)', () => {
  const r = computeScore([
    { outcome: 'pass', weight: 5 },  // cédula ok
    { outcome: 'pass', weight: 5 },  // teléfono ok
    { outcome: 'pass', weight: 5 },  // nombre consistente
  ]); // 70 + 15 = 85
  assert.equal(r.score, 85);
  assert.equal(r.level, 'green');
});

test('score: caso yellow (40-74)', () => {
  const r = computeScore([
    { outcome: 'warn', weight: -15 }, // teléfono inválido
    { outcome: 'warn', weight: -10 }, // email descartable
  ]); // 70 - 25 = 45
  assert.equal(r.score, 45);
  assert.equal(r.level, 'yellow');
});

test('score: caso red (<40)', () => {
  const r = computeScore([
    { outcome: 'fail', weight: -30 }, // cédula inválida
    { outcome: 'warn', weight: -25 }, // sanción solo por nombre
  ]); // 70 - 55 = 15
  assert.equal(r.score, 15);
  assert.equal(r.level, 'red');
});

test('score: un crítico se impone (score 0, red) aunque haya positivos', () => {
  const r = computeScore([
    { outcome: 'pass', weight: 20 },
    { outcome: 'pass', weight: 15 },
    { outcome: 'critical', weight: 0 }, // lista negra / id sancionado / interpol+dob
  ]);
  assert.equal(r.score, 0);
  assert.equal(r.level, 'red');
});

test('score: se acota a 0..100', () => {
  const low = computeScore([{ outcome: 'fail', weight: -500 }]);
  assert.equal(low.score, 0);
  assert.equal(low.level, 'red');

  const high = computeScore([{ outcome: 'pass', weight: 500 }]);
  assert.equal(high.score, 100);
  assert.equal(high.level, 'green');
});

test('score: mayoría de señales caídas → nivel mínimo yellow + degraded', () => {
  const r = computeScore([
    { outcome: 'unavailable', weight: 0 },
    { outcome: 'unavailable', weight: 0 },
    { outcome: 'fail', weight: -40 }, // de por sí daría red (30)
  ]); // 2 de 3 unavailable → degraded, red se eleva a yellow
  assert.equal(r.degraded, true);
  assert.equal(r.score, 30);
  assert.equal(r.level, 'yellow');
});

test('score: unavailable no suma ni resta', () => {
  const r = computeScore([
    { outcome: 'pass', weight: 5 },
    { outcome: 'unavailable', weight: 999 }, // ignorado
  ]); // 70 + 5 = 75
  assert.equal(r.score, 75);
  assert.equal(r.level, 'green');
  assert.equal(r.degraded, false); // 1 de 2 no es "más de la mitad"
});

test('levelFor: límites exactos', () => {
  assert.equal(levelFor(75), 'green');
  assert.equal(levelFor(74), 'yellow');
  assert.equal(levelFor(40), 'yellow');
  assert.equal(levelFor(39), 'red');
});
