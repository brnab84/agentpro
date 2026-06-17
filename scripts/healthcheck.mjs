// Read-only health-check against a running AgentPro instance (the Railway deploy
// or a local server). Hits public endpoints and reports status. Never writes data.
//
//   node scripts/healthcheck.mjs https://tu-app.up.railway.app
//   QA_BASE_URL=https://tu-app.up.railway.app node scripts/healthcheck.mjs
//
// Exit code 0 = all OK, 1 = some check failed, 2 = bad usage.

const BASE = (process.argv[2] || process.env.QA_BASE_URL || '').replace(/\/$/, '');
if (!BASE) {
  console.error('Uso: node scripts/healthcheck.mjs <BASE_URL>   (o QA_BASE_URL=…)');
  process.exit(2);
}

// [method, path, expectedStatus]
const CHECKS = [
  ['GET', '/api/version', 200],
  ['GET', '/', 200],
  ['GET', '/landing', 200],
  ['GET', '/robots.txt', 200],
  ['GET', '/sitemap.xml', 200],
];

let failures = 0;
for (const [method, path, expected] of CHECKS) {
  try {
    const res = await fetch(BASE + path, { method, redirect: 'manual', signal: AbortSignal.timeout(15000) });
    const ok = res.status === expected || (res.status >= 200 && res.status < 400);
    console.log(`${ok ? '✅' : '❌'} ${method} ${path} → ${res.status}`);
    if (!ok) failures++;
  } catch (err) {
    console.log(`❌ ${method} ${path} → ${err.message}`);
    failures++;
  }
}

try {
  const v = await (await fetch(BASE + '/api/version', { signal: AbortSignal.timeout(15000) })).json();
  console.log(`\nVersión desplegada: ${v.version || JSON.stringify(v)}`);
} catch { /* already reported above */ }

console.log(failures ? `\n❌ ${failures} chequeo(s) fallaron` : '\n✅ Todo OK');
process.exit(failures ? 1 : 0);
