import test from 'node:test';
import assert from 'node:assert/strict';
import { isPrivateIp, assertPublicUrl } from '../src/utils/ssrf.js';

test('isPrivateIp flags internal addresses', () => {
  assert.equal(isPrivateIp('127.0.0.1'), true);
  assert.equal(isPrivateIp('10.0.0.5'), true);
  assert.equal(isPrivateIp('192.168.1.1'), true);
  assert.equal(isPrivateIp('169.254.169.254'), true); // cloud metadata
  assert.equal(isPrivateIp('::1'), true);
  assert.equal(isPrivateIp('8.8.8.8'), false);
});

test('assertPublicUrl rejects internal IPs and non-http schemes', async () => {
  await assert.rejects(() => assertPublicUrl('http://127.0.0.1/'), /interna/i);
  await assert.rejects(() => assertPublicUrl('http://169.254.169.254/latest/meta-data'), /interna/i);
  await assert.rejects(() => assertPublicUrl('file:///etc/passwd'), /http/i);
  await assert.rejects(() => assertPublicUrl('not-a-url'), /inválida|URL/i);
});

test('assertPublicUrl allows a public IP literal', async () => {
  await assert.doesNotReject(() => assertPublicUrl('http://8.8.8.8/'));
});
