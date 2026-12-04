import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeName, nameTokens, jaroWinkler, bestNameMatch, NAME_MATCH_THRESHOLD } from '../src/modules/verification/sanctions.match.js';

test('normalizeName: sin tildes, minúsculas, colapsa espacios', () => {
  assert.equal(normalizeName('  José  MARÍA  Peña-López '), 'jose maria pena lopez');
  assert.equal(normalizeName('O’Brien, Juan'), 'o brien juan');
});

test('nameTokens: únicos, >=2 chars, ordenados', () => {
  assert.deepEqual(nameTokens('Juan Carlos Pérez'), ['carlos', 'juan', 'perez']);
  assert.deepEqual(nameTokens('A. Juan'), ['juan']); // 'a' descartado (<2)
});

test('jaroWinkler: valores clásicos conocidos', () => {
  assert.ok(Math.abs(jaroWinkler('martha', 'marhta') - 0.9611) < 0.01);
  assert.ok(Math.abs(jaroWinkler('dwayne', 'duane') - 0.84) < 0.01);
  assert.ok(Math.abs(jaroWinkler('dixon', 'dicksonx') - 0.8133) < 0.01);
  assert.equal(jaroWinkler('abc', 'abc'), 1);
  assert.equal(jaroWinkler('', 'abc'), 0);
});

test('bestNameMatch: coincide por encima del umbral (robusto al orden)', () => {
  const r = bestNameMatch('Juan Pérez', ['PEREZ, JUAN', 'Otro Nombre']);
  assert.equal(r.matched, true);
  assert.ok(r.score >= NAME_MATCH_THRESHOLD);
  assert.equal(r.candidate, 'PEREZ, JUAN');
});

test('bestNameMatch: nombre distinto no matchea', () => {
  const r = bestNameMatch('Juan Pérez', ['María González', 'Pedro Ramírez']);
  assert.equal(r.matched, false);
  assert.ok(r.score < NAME_MATCH_THRESHOLD);
});

test('bestNameMatch: sin candidatos o nombre vacío → no match', () => {
  assert.equal(bestNameMatch('', ['Algo']).matched, false);
  assert.equal(bestNameMatch('Juan', []).matched, false);
});
