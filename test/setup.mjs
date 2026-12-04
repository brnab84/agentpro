// Shared test setup: provide dummy required env so modules import without a real
// database/secret. Imported FIRST in any test that loads app/env-dependent code.
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/agentpro_test_dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';

// Verificación de visitantes: claves dummy para que crypto.js importe y cifre en tests.
// La ENC key debe decodificar a 32 bytes (AES-256-GCM).
process.env.VERIFICATION_ENC_KEY = process.env.VERIFICATION_ENC_KEY || Buffer.alloc(32, 7).toString('base64');
process.env.VERIFICATION_HASH_KEY = process.env.VERIFICATION_HASH_KEY || 'test-hmac-secret';
