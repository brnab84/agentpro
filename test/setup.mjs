// Shared test setup: provide dummy required env so modules import without a real
// database/secret. Imported FIRST in any test that loads app/env-dependent code.
process.env.MONGO_URI = process.env.MONGO_URI || 'mongodb://127.0.0.1:27017/agentpro_test_dummy';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'test-secret';
process.env.NODE_ENV = process.env.NODE_ENV || 'test';
