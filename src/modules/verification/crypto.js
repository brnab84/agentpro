// Cifrado de la cédula en reposo (AES-256-GCM) y HMAC para búsquedas.
// La clave sale de env; nunca se hardcodea. Formato del ciphertext: "gcm1:<iv>:<tag>:<data>"
// (cada parte en base64). El prefijo versiona el esquema para rotaciones futuras.
import crypto from 'node:crypto';
import { env } from '../../config/env.js';

const ALGO = 'aes-256-gcm';
const IV_BYTES = 12;
const PREFIX = 'gcm1';

function encKey() {
  const b64 = env.verificationEncKey;
  if (!b64) throw new Error('VERIFICATION_ENC_KEY not configured');
  const key = Buffer.from(b64, 'base64');
  if (key.length !== 32) throw new Error('VERIFICATION_ENC_KEY must decode to 32 bytes (base64)');
  return key;
}

function hashKey() {
  const k = env.verificationHashKey;
  if (!k) throw new Error('VERIFICATION_HASH_KEY not configured');
  return k;
}

// Cifra un texto (ej. la cédula normalizada). Devuelve el payload serializado.
export function encrypt(plaintext) {
  if (plaintext === null || plaintext === undefined || String(plaintext) === '') {
    throw new Error('encrypt: empty plaintext');
  }
  const iv = crypto.randomBytes(IV_BYTES);
  const cipher = crypto.createCipheriv(ALGO, encKey(), iv);
  const data = Buffer.concat([cipher.update(String(plaintext), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [PREFIX, iv.toString('base64'), tag.toString('base64'), data.toString('base64')].join(':');
}

// Descifra un payload producido por encrypt(). Lanza si el dato fue alterado (GCM auth).
export function decrypt(payload) {
  if (!payload || typeof payload !== 'string') throw new Error('decrypt: invalid payload');
  const parts = payload.split(':');
  if (parts.length !== 4 || parts[0] !== PREFIX) throw new Error('decrypt: unrecognized payload format');
  const [, ivB64, tagB64, dataB64] = parts;
  const decipher = crypto.createDecipheriv(ALGO, encKey(), Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  const out = Buffer.concat([decipher.update(Buffer.from(dataB64, 'base64')), decipher.final()]);
  return out.toString('utf8');
}

// HMAC-SHA256 determinístico (hex). El caller pasa el valor YA normalizado (ver cedula.js)
// para que la misma cédula produzca siempre el mismo hash (búsqueda y lista negra).
export function hmac(value) {
  if (value === null || value === undefined || String(value) === '') throw new Error('hmac: empty value');
  return crypto.createHmac('sha256', hashKey()).update(String(value)).digest('hex');
}
