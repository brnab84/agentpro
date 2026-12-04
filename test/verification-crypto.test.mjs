import './setup.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { encrypt, decrypt, hmac } from '../src/modules/verification/crypto.js';

test('crypto: ida y vuelta del cifrado', () => {
  const plain = '8-123-456';
  const enc = encrypt(plain);
  assert.notEqual(enc, plain, 'el ciphertext no es el texto plano');
  assert.match(enc, /^gcm1:/, 'lleva prefijo de versión');
  assert.equal(decrypt(enc), plain, 'descifra al original');
});

test('crypto: dos cifrados del mismo texto difieren (IV aleatorio)', () => {
  const a = encrypt('8-123-456');
  const b = encrypt('8-123-456');
  assert.notEqual(a, b, 'IV aleatorio → ciphertexts distintos');
  assert.equal(decrypt(a), decrypt(b), 'ambos descifran al mismo valor');
});

test('crypto: un payload alterado no descifra (auth GCM)', () => {
  const enc = encrypt('8-123-456');
  const parts = enc.split(':');
  // alterar el último byte del dato cifrado
  const data = Buffer.from(parts[3], 'base64');
  data[data.length - 1] ^= 0xff;
  parts[3] = data.toString('base64');
  assert.throws(() => decrypt(parts.join(':')), 'debe fallar la verificación de integridad');
});

test('crypto: formato de payload inválido lanza', () => {
  assert.throws(() => decrypt('no-es-un-payload'));
  assert.throws(() => decrypt(''));
  assert.throws(() => decrypt('aes:1:2:3')); // prefijo desconocido
});

test('crypto: hmac es estable y hex de 64 chars', () => {
  const h1 = hmac('8-123-456');
  const h2 = hmac('8-123-456');
  assert.equal(h1, h2, 'mismo input → mismo hash');
  assert.match(h1, /^[0-9a-f]{64}$/, 'SHA-256 en hex');
  assert.notEqual(hmac('8-123-456'), hmac('8-123-457'), 'inputs distintos → hashes distintos');
});

test('crypto: encrypt/hmac rechazan valores vacíos', () => {
  assert.throws(() => encrypt(''));
  assert.throws(() => encrypt(null));
  assert.throws(() => hmac(''));
});
