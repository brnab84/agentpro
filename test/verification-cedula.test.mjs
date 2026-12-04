import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeCedula, isValidCedula, last4 } from '../src/modules/verification/cedula.js';

test('cedula: formatos válidos', () => {
  assert.equal(normalizeCedula('8-123-456'), '8-123-456');
  assert.equal(normalizeCedula('13-9-9'), '13-9-9');
  assert.equal(normalizeCedula('PE-8-888'), 'PE-8-888');
  assert.equal(normalizeCedula('E-8-88888'), 'E-8-88888');
  assert.equal(normalizeCedula('N-20-30'), 'N-20-30');
  assert.equal(normalizeCedula('1AV-23-456'), '1AV-23-456');
  assert.equal(normalizeCedula('1PI-9-99'), '1PI-9-99');
});

test('cedula: normaliza espacios, mayúsculas y ceros a la izquierda', () => {
  assert.equal(normalizeCedula('  8-0123-0045 '), '8-123-45');
  assert.equal(normalizeCedula('08-123-456'), '8-123-456');
  assert.equal(normalizeCedula('pe-8-888'), 'PE-8-888');
  assert.equal(normalizeCedula('1av-23-456'), '1AV-23-456');
});

test('cedula: formatos inválidos', () => {
  for (const bad of [
    '', '   ', 'abc', '8-1', '8-1-2-3', 'X-1-1',
    '14-1-1',       // provincia > 13
    '0-1-1',        // provincia 0
    '8-123456-1',   // tomo 6 dígitos (máx 5)
    '8-1-1234567',  // asiento 7 dígitos (máx 6)
    '1NB-1-1',      // sufijo de comarca no soportado
    '8--1',         // segmento vacío
    'PE-8',         // faltan segmentos
  ]) {
    assert.equal(isValidCedula(bad), false, `debería ser inválida: "${bad}"`);
    assert.equal(normalizeCedula(bad), null, `normalize null: "${bad}"`);
  }
  assert.equal(isValidCedula(null), false);
  assert.equal(isValidCedula(undefined), false);
});

test('cedula: tomo de 5 y asiento de 6 dígitos son válidos (límites)', () => {
  assert.equal(normalizeCedula('8-12345-123456'), '8-12345-123456');
});

test('cedula: last4 toma los últimos 4 dígitos de la forma normalizada', () => {
  assert.equal(last4('8-123-456'), '3456');   // '8123456' → '3456'
  assert.equal(last4('PE-8-9'), '89');         // '89' → solo hay 2 dígitos
  assert.equal(last4('8-0001-0002'), '812');   // normaliza a '8-1-2' → '812'
});
