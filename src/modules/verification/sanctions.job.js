// Job de descarga/refresh de listas de sanciones (OFAC SDN + ONU consolidada).
// Corre al arranque (diferido) y según SANCTIONS_REFRESH_CRON. Persiste en Mongo
// (colección SanctionEntry). Nunca corre en tests (se engancha solo en server.js start()).
import cron from 'node-cron';
import { SanctionEntry } from '../../models/SanctionEntry.js';
import { parseOfacCsv, parseUnXml } from './sanctions.parse.js';
import { nameTokens } from './sanctions.match.js';
import { env } from '../../config/env.js';

const FETCH_TIMEOUT_MS = 90_000;
const UA = 'AgentPro-SanctionsBot/1.0 (+compliance refresh)';
const INSERT_CHUNK = 1000;

async function fetchText(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`HTTP ${res.status} al bajar ${url}`);
  return res.text();
}

// Convierte las entradas parseadas en docs de Mongo (con tokens para el prefiltro).
function toDocs(parsed) {
  const now = new Date();
  return parsed
    .map((e) => {
      const names = e.names && e.names.length ? e.names : [e.name];
      const tokenSet = new Set();
      for (const n of names) for (const t of nameTokens(n)) tokenSet.add(t);
      return {
        source: e.source, entryId: e.entryId || '', name: e.name, names,
        tokens: [...tokenSet], nationality: e.nationality || '', dob: e.dob || '',
        program: e.program || '', type: e.type || '', refreshedAt: now,
      };
    })
    .filter((d) => d.tokens.length > 0);
}

// Reemplaza TODAS las entradas de una fuente. Si el parseo dio 0, aborta (conserva lo viejo).
async function replaceSource(source, docs) {
  if (!docs.length) throw new Error(`${source}: 0 entradas parseadas, se conserva la lista anterior`);
  await SanctionEntry.deleteMany({ source });
  for (let i = 0; i < docs.length; i += INSERT_CHUNK) {
    await SanctionEntry.insertMany(docs.slice(i, i + INSERT_CHUNK), { ordered: false });
  }
  return docs.length;
}

export async function refreshOfac() {
  return replaceSource('OFAC', toDocs(parseOfacCsv(await fetchText(env.ofacSdnCsvUrl))));
}

export async function refreshUn() {
  return replaceSource('UN', toDocs(parseUnXml(await fetchText(env.unConsolidatedXmlUrl))));
}

// Corre ambas fuentes; un error en una no corta la otra. No loguea datos personales.
export async function refreshAllSanctions() {
  const results = {};
  for (const [name, fn] of [['OFAC', refreshOfac], ['UN', refreshUn]]) {
    try {
      results[name] = await fn();
      console.log(`[sanctions] ${name}: ${results[name]} entradas actualizadas`);
    } catch (err) {
      results[name] = `error: ${err.message}`;
      console.error(`[sanctions] ${name} falló:`, err.message);
    }
  }
  return results;
}

// Programa el refresh. Se llama desde server.js start() (nunca en tests).
export function scheduleSanctionsRefresh() {
  if (env.nodeEnv === 'test') return null;
  // Primera corrida diferida al arranque (best-effort).
  setTimeout(() => { refreshAllSanctions().catch(() => {}); }, 15_000);

  if (!cron.validate(env.sanctionsRefreshCron)) {
    console.error('[sanctions] SANCTIONS_REFRESH_CRON inválido:', env.sanctionsRefreshCron);
    return null;
  }
  console.log('[sanctions] refresh programado:', env.sanctionsRefreshCron);
  return cron.schedule(env.sanctionsRefreshCron, () => { refreshAllSanctions().catch(() => {}); });
}
