import test from 'node:test';
import assert from 'node:assert/strict';
import { redactCedulas, findCedula } from '../src/modules/verification/cedula.js';

// Redacción de cédula en texto libre: nunca persistir la cédula en claro en transcripts.

test('redactCedulas: enmascara una cédula suelta dejando los últimos 4', () => {
  assert.equal(redactCedulas('8-123-456'), '***-***-3456');
});

test('redactCedulas: enmascara la cédula dentro de una frase y conserva el resto', () => {
  assert.equal(redactCedulas('Hola, mi cédula es 8-123-456, gracias'), 'Hola, mi cédula es ***-***-3456, gracias');
});

test('redactCedulas: soporta prefijos de letra y comarcas', () => {
  assert.equal(redactCedulas('E-8-888'), '***-***-8888');
  assert.equal(redactCedulas('PE-12-3456'), '***-***-3456');
  assert.equal(redactCedulas('1AV-9-99'), '***-***-1999');
});

test('redactCedulas: NO toca teléfonos ni números que no son cédula', () => {
  assert.equal(redactCedulas('llamame al 6123-4567'), 'llamame al 6123-4567'); // 2 partes → no es cédula
  assert.equal(redactCedulas('cuesta 1500 dolares'), 'cuesta 1500 dolares');
  assert.equal(redactCedulas('provincia 99-1-1'), 'provincia 99-1-1');       // provincia fuera de 1-13
});

test('redactCedulas: texto sin cédula queda igual; no-strings pasan sin romper', () => {
  assert.equal(redactCedulas('sin datos sensibles'), 'sin datos sensibles');
  assert.equal(redactCedulas(''), '');
  assert.equal(redactCedulas(null), null);
});

test('findCedula: devuelve la forma canónica de la primera cédula del texto', () => {
  assert.equal(findCedula('mi cédula: 08-0123-0456 ok'), '8-123-456');
  assert.equal(findCedula('no hay nada acá'), null);
  assert.equal(findCedula('tel 6123-4567'), null);
});
