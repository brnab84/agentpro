import test from 'node:test';
import assert from 'node:assert/strict';
import { run as phone } from '../src/modules/verification/providers/phone.provider.js';
import { run as email } from '../src/modules/verification/providers/email.provider.js';
import { run as consistency } from '../src/modules/verification/providers/consistency.provider.js';

test('phone: móvil de Panamá válido → pass', async () => {
  const s = await phone({ phone: '+50760001234' });
  assert.equal(s.outcome, 'pass');
  assert.equal(s.evidence.country, 'PA');
  assert.ok(s.weight > 0);
});

test('phone: número de otro país o inválido → warn', async () => {
  const s = await phone({ phone: '+5491135054055' }); // Argentina
  assert.equal(s.outcome, 'warn');
  assert.notEqual(s.evidence.country, 'PA');
  assert.ok(s.weight < 0);
});

test('phone: sin teléfono o no interpretable → unavailable (no penaliza)', async () => {
  assert.equal((await phone({ phone: '' })).outcome, 'unavailable');
  assert.equal((await phone({})).outcome, 'unavailable');
  assert.equal((await phone({ phone: 'ig_17841400000000000' })).outcome, 'unavailable');
  assert.equal((await phone({ phone: 'holanomail' })).outcome, 'unavailable');
});

test('email: dominio descartable → warn', async () => {
  const s = await email({ email: 'test@mailinator.com' });
  assert.equal(s.outcome, 'warn');
  assert.equal(s.evidence.domain, 'mailinator.com');
});

test('email: formato inválido → warn; sin email → unavailable', async () => {
  assert.equal((await email({ email: 'no-es-un-email' })).outcome, 'warn');
  assert.equal((await email({ email: '' })).outcome, 'unavailable');
  assert.equal((await email({})).outcome, 'unavailable');
});

test('consistency: nombres que comparten token → pass', async () => {
  const s = await consistency({ fullName: 'Juan Carlos Pérez', displayName: 'Juan Pérez' });
  assert.equal(s.outcome, 'pass');
  assert.ok(s.weight > 0);
});

test('consistency: sin coincidencia → warn leve', async () => {
  const s = await consistency({ fullName: 'María González', displayName: 'Pepe' });
  assert.equal(s.outcome, 'warn');
  assert.ok(s.weight < 0);
});

test('consistency: faltan datos → unavailable', async () => {
  assert.equal((await consistency({ fullName: '', displayName: 'x' })).outcome, 'unavailable');
  assert.equal((await consistency({ fullName: 'Juan', displayName: '' })).outcome, 'unavailable');
});
