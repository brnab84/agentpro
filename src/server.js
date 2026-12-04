import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { scheduleSanctionsRefresh } from './modules/verification/sanctions.job.js';

async function start() {
  await connectDB();
  const app = createApp();
  app.listen(env.port, () => console.log(`AgentPro running on :${env.port}`));
  // Job diario de listas de sanciones (OFAC/ONU). No corre en tests (gated por NODE_ENV).
  scheduleSanctionsRefresh();
}

start().catch((err) => {
  console.error('Failed to start', err);
  process.exit(1);
});
