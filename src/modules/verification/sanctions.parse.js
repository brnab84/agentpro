// Parsers PUROS de las listas de sanciones (sin red, sin DB) — testeables.
// OFAC SDN: CSV sin encabezado. ONU: XML consolidado del Consejo de Seguridad.
import { XMLParser } from 'fast-xml-parser';

// Limpia un valor de OFAC: '-0-' y vacío → ''.
function clean(v) {
  const t = String(v ?? '').trim();
  return t === '' || t === '-0-' ? '' : t;
}

// CSV robusto (campos entre comillas, comas y saltos de línea embebidos, comillas dobladas).
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  const s = String(text || '').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inQuotes) {
      if (c === '"') {
        if (s[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else field += c;
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n') {
      row.push(field); rows.push(row); row = []; field = '';
    } else {
      field += c;
    }
  }
  if (field.length > 0 || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

// OFAC SDN.CSV → [{ source, entryId, name, names, type, program }]
// Columnas (sin header): 0 ent_num, 1 SDN_Name, 2 SDN_Type, 3 Program, ...
export function parseOfacCsv(text) {
  const out = [];
  for (const r of parseCsv(text)) {
    if (r.length < 2) continue;
    const name = clean(r[1]);
    if (!name) continue;
    out.push({ source: 'OFAC', entryId: clean(r[0]), name, names: [name], type: clean(r[2]), program: clean(r[3]) });
  }
  return out;
}

const asArray = (v) => (v === null || v === undefined ? [] : Array.isArray(v) ? v : [v]);

// ONU lista consolidada (XML) → [{ source, entryId, name, names, nationality, dob, program }]
// Solo personas (INDIVIDUALS/INDIVIDUAL).
export function parseUnXml(xmlText) {
  const parser = new XMLParser({ ignoreAttributes: true, parseTagValue: false, trimValues: true });
  const doc = parser.parse(String(xmlText || ''));
  const root = doc?.CONSOLIDATED_LIST || doc || {};
  const individuals = asArray(root?.INDIVIDUALS?.INDIVIDUAL);
  const out = [];
  for (const ind of individuals) {
    const parts = [ind.FIRST_NAME, ind.SECOND_NAME, ind.THIRD_NAME, ind.FOURTH_NAME]
      .map((x) => (x === null || x === undefined ? '' : String(x).trim()))
      .filter(Boolean);
    const name = parts.join(' ').trim();
    if (!name) continue;
    const aliases = asArray(ind.INDIVIDUAL_ALIAS)
      .map((a) => (a && a.ALIAS_NAME !== undefined && a.ALIAS_NAME !== null ? String(a.ALIAS_NAME).trim() : ''))
      .filter(Boolean);
    const nationality = asArray(ind.NATIONALITY?.VALUE).map((x) => String(x)).filter(Boolean).join(', ');
    const dobNode = asArray(ind.INDIVIDUAL_DATE_OF_BIRTH)[0] || {};
    const dob = String(dobNode.DATE || dobNode.YEAR || '');
    const program = String(ind.UN_LIST_TYPE?.VALUE ?? ind.UN_LIST_TYPE ?? '');
    out.push({ source: 'UN', entryId: String(ind.DATAID ?? ''), name, names: [name, ...aliases], nationality, dob, program });
  }
  return out;
}
