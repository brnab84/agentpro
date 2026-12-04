import { readFileSync } from 'fs';
import { join } from 'path';
import { getAnthropic } from '../../config/anthropic.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { Lead } from '../../models/Lead.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import * as leadsService from '../leads/leads.service.js';
import * as apptService from '../appointments/appointments.service.js';
import * as propsService from '../properties/properties.service.js';
import { togglePropertyPublished } from '../portal/portal.service.js';
import { Property } from '../../models/Property.js';
import { createCalendarEvent } from '../google/google.service.js';

// Help assistant: answers user questions about how to use AgentPro, grounded in
// the knowledge base markdown (loaded once and cached), and can take actions on
// the user's leads via tool use (function calling).
let _kb = null;
function knowledgeBase() {
  if (_kb !== null) return _kb;
  try {
    _kb = readFileSync(join(process.cwd(), 'docs', 'AYUDA-CRM.md'), 'utf-8');
  } catch {
    _kb = 'Guía no disponible.';
  }
  return _kb;
}

const MAX_HISTORY = 12;
const MAX_TOOL_ROUNDS = 5;
const LEAD_STAGES = ['new', 'qualified', 'visit', 'closed', 'lost'];
const STAGE_ES = { new: 'nuevo', qualified: 'calificado', visit: 'visita', closed: 'cerrado', lost: 'perdido' };
const PROP_OPERATIONS = ['sale', 'rent'];
const PROP_TYPES = ['house', 'apartment', 'land', 'commercial', 'office', 'warehouse'];

function buildSystemPrompt() {
  let nowStr = '';
  try { nowStr = new Date().toLocaleString('es-CO', { timeZone: 'America/Bogota', dateStyle: 'full', timeStyle: 'short' }); }
  catch { nowStr = new Date().toISOString(); }

  return `Sos el asistente de AgentPro, un CRM inmobiliario. Ayudás al usuario a usar la app y además podés EJECUTAR acciones (leads y visitas) usando las herramientas disponibles.

Contexto temporal:
- Ahora es: ${nowStr}.
- Asumí la zona horaria de Colombia (UTC-05:00) salvo que el usuario indique otra. Cuando agendes, pasá la fecha/hora en ISO 8601 con offset, ej: 2026-06-19T16:00:00-05:00. Resolvé expresiones como "mañana", "el viernes 16hs" a esa fecha/hora concreta.

Reglas generales:
- Respondé SIEMPRE en español rioplatense, amable y concreto.
- Para preguntas de "cómo se usa", basate ÚNICAMENTE en la GUÍA de abajo; no inventes funciones.
- Sé breve (2 a 6 oraciones o una lista corta).
- Nunca pidas ni manejes contraseñas, tarjetas ni datos sensibles.

Acciones (herramientas):
- Leads: crear (create_lead), buscar (search_leads), cambiar etapa (update_lead_stage).
- Visitas: agendar una cita con un lead (schedule_appointment), que la sube a Google Calendar si está conectado.
- Propiedades: crear (create_property), buscar (search_properties) y publicar/despublicar en el portal (set_property_published).
- ANTES de crear/modificar/agendar/publicar, CONFIRMÁ mostrando los datos exactos (ej: "Voy a publicar 'Depto 2 amb en Palermo' en el portal. ¿Confirmás?"). Recién cuando diga que sí, llamá a la herramienta.
- Para buscar (search_leads / search_properties) NO hace falta confirmar.
- Si faltan datos obligatorios (nombre del lead; lead y fecha/hora para agendar; título para una propiedad), pedilos antes.
- Para publicar una propiedad necesitás su id: si no lo tenés, buscala con search_properties.
- Etapas de lead: nuevo (new), calificado (qualified), visita (visit), cerrado (closed), perdido (lost).
- Propiedad — operación: sale (venta) | rent (alquiler). Tipo: house (casa) | apartment (departamento) | land (terreno) | commercial (local/comercial) | office (oficina) | warehouse (depósito). Traducí lo que diga el usuario a esos valores.
- Después de ejecutar una acción, confirmá en lenguaje natural lo que hiciste.

=== GUÍA DE AGENTPRO ===
${knowledgeBase()}
=== FIN DE LA GUÍA ===`;
}

const TOOLS = [
  {
    name: 'create_lead',
    description: 'Crea un nuevo lead (contacto/prospecto) en el CRM del usuario. Confirmá con el usuario antes de llamar a esta herramienta.',
    input_schema: {
      type: 'object',
      properties: {
        name:    { type: 'string', description: 'Nombre del lead (obligatorio)' },
        contact: { type: 'string', description: 'Teléfono, WhatsApp o email de contacto' },
        intent:  { type: 'string', description: 'Qué busca / nota breve (ej: "alquiler 2 amb en Cali")' },
        budget:  { type: 'number', description: 'Presupuesto en números, si lo menciona' },
        stage:   { type: 'string', enum: LEAD_STAGES, description: 'Etapa inicial; por defecto "new"' },
      },
      required: ['name'],
    },
  },
  {
    name: 'search_leads',
    description: 'Busca leads por nombre/contacto y/o etapa. No requiere confirmación.',
    input_schema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Texto a buscar en nombre o contacto' },
        stage: { type: 'string', enum: LEAD_STAGES, description: 'Filtrar por etapa' },
      },
    },
  },
  {
    name: 'update_lead_stage',
    description: 'Cambia la etapa de un lead existente. Necesitás el lead_id (obtenelo antes con search_leads). Confirmá antes de llamar.',
    input_schema: {
      type: 'object',
      properties: {
        lead_id: { type: 'string', description: 'ID del lead a actualizar' },
        stage:   { type: 'string', enum: LEAD_STAGES, description: 'Nueva etapa' },
      },
      required: ['lead_id', 'stage'],
    },
  },
  {
    name: 'schedule_appointment',
    description: 'Agenda una visita/cita con un lead y la sube a Google Calendar (si está conectado). Confirmá con el usuario antes de llamar.',
    input_schema: {
      type: 'object',
      properties: {
        lead_id:      { type: 'string', description: 'ID del lead (si lo tenés de search_leads)' },
        lead_name:    { type: 'string', description: 'Nombre del lead si no tenés el id; se buscará en la cuenta' },
        datetime:     { type: 'string', description: 'Fecha y hora en ISO 8601 con offset, ej: 2026-06-19T16:00:00-05:00' },
        duration_min: { type: 'number', description: 'Duración en minutos (por defecto 60)' },
        notes:        { type: 'string', description: 'Nota o motivo de la visita' },
        national_id:  { type: 'string', description: 'Cédula panameña del visitante (opcional). Si el tenant tiene verificación activa, dispara el informe de confiabilidad.' },
        full_name:    { type: 'string', description: 'Nombre legal completo del visitante (opcional, para la verificación)' },
      },
      required: ['datetime'],
    },
  },
  {
    name: 'create_property',
    description: 'Crea una propiedad en el inventario. Confirmá con el usuario antes de llamar. Si el usuario pide publicarla, pasá publish=true.',
    input_schema: {
      type: 'object',
      properties: {
        title:       { type: 'string', description: 'Título de la propiedad (obligatorio)' },
        price:       { type: 'number', description: 'Precio en números' },
        currency:    { type: 'string', description: 'Moneda, ej USD o COP (por defecto USD)' },
        operation:   { type: 'string', enum: PROP_OPERATIONS, description: 'sale (venta) o rent (alquiler)' },
        type:        { type: 'string', enum: PROP_TYPES, description: 'Tipo de propiedad' },
        zone:        { type: 'string', description: 'Zona / barrio' },
        address:     { type: 'string', description: 'Dirección' },
        beds:        { type: 'number', description: 'Ambientes / dormitorios' },
        baths:       { type: 'number', description: 'Baños' },
        area:        { type: 'number', description: 'Superficie en m²' },
        description: { type: 'string', description: 'Descripción' },
        publish:     { type: 'boolean', description: 'Si true, la publica en el portal al crearla' },
      },
      required: ['title'],
    },
  },
  {
    name: 'search_properties',
    description: 'Busca propiedades del inventario por texto (título/zona/dirección) y/o operación/tipo. No requiere confirmación.',
    input_schema: {
      type: 'object',
      properties: {
        query:     { type: 'string', description: 'Texto a buscar en título, zona o dirección' },
        operation: { type: 'string', enum: PROP_OPERATIONS },
        type:      { type: 'string', enum: PROP_TYPES },
      },
    },
  },
  {
    name: 'set_property_published',
    description: 'Publica o despublica una propiedad en el portal público. Necesitás el property_id (buscalo con search_properties). Confirmá antes de llamar.',
    input_schema: {
      type: 'object',
      properties: {
        property_id: { type: 'string', description: 'ID de la propiedad' },
        published:   { type: 'boolean', description: 'true para publicar, false para quitar del portal' },
      },
      required: ['property_id', 'published'],
    },
  },
];

/** Execute a tool call scoped to the authenticated tenant. Never trusts ids from text for scoping. */
async function executeTool(name, input, ctx) {
  const { tenantId } = ctx;
  if (name === 'create_lead') {
    if (!input?.name?.trim()) return { error: 'Falta el nombre del lead' };
    const lead = await leadsService.create(tenantId, {
      name: input.name.trim(),
      contact: (input.contact || '').toString().trim(),
      intent: (input.intent || '').toString().trim(),
      budget: Number.isFinite(Number(input.budget)) ? Number(input.budget) : undefined,
      stage: LEAD_STAGES.includes(input.stage) ? input.stage : 'new',
      source: 'manual',
    });
    ctx.changed = true;
    return { ok: true, id: String(lead._id), name: lead.name, stage: lead.stage };
  }

  if (name === 'search_leads') {
    const query = { tenantId };
    if (LEAD_STAGES.includes(input?.stage)) query.stage = input.stage;
    if (input?.query?.trim()) {
      const rx = new RegExp(escapeRegex(input.query.trim()), 'i');
      query.$or = [{ name: rx }, { contact: rx }];
    }
    const leads = await Lead.find(query).sort({ createdAt: -1 }).limit(10)
      .select('name contact stage budget intent');
    return {
      count: leads.length,
      leads: leads.map(l => ({ id: String(l._id), name: l.name, contact: l.contact || '', stage: l.stage, budget: l.budget || 0, intent: l.intent || '' })),
    };
  }

  if (name === 'update_lead_stage') {
    if (!LEAD_STAGES.includes(input?.stage)) return { error: 'Etapa inválida' };
    try {
      const lead = await leadsService.update(tenantId, input.lead_id, { stage: input.stage });
      ctx.changed = true;
      return { ok: true, id: String(lead._id), name: lead.name, stage: lead.stage };
    } catch {
      return { error: 'No encontré ese lead en tu cuenta' };
    }
  }

  if (name === 'schedule_appointment') {
    // Resolve the lead (scoped to tenant).
    let lead = null;
    if (input?.lead_id) lead = await Lead.findOne({ _id: input.lead_id, tenantId }).select('name');
    if (!lead && input?.lead_name?.trim()) {
      const rx = new RegExp(escapeRegex(input.lead_name.trim()), 'i');
      const found = await Lead.find({ tenantId, name: rx }).limit(5).select('name');
      if (found.length === 1) lead = found[0];
      else if (found.length === 0) return { error: `No encontré un lead llamado "${input.lead_name}". Crealo primero o revisá el nombre.` };
      else return { error: `Hay varios leads que coinciden con "${input.lead_name}": ${found.map(f => f.name).join(', ')}. Decime cuál (o su id).` };
    }
    if (!lead) return { error: 'Necesito saber con qué lead es la visita (nombre o id).' };

    const when = new Date(input.datetime);
    if (isNaN(when.getTime())) return { error: 'La fecha/hora no es válida.' };

    const appt = await apptService.create(tenantId, {
      leadId: lead._id,
      datetime: when,
      nationalId: input.national_id,
      fullName: input.full_name,
    });
    ctx.changed = true;

    // Best-effort: push to Google Calendar if connected.
    let calendar;
    try {
      const ev = await createCalendarEvent(tenantId, {
        summary: `Visita: ${lead.name}`,
        description: input.notes || '',
        startISO: input.datetime,
        durationMin: Number(input.duration_min) || 60,
      });
      appt.calendarSyncId = ev.eventId;
      await appt.save();
      calendar = { synced: true };
    } catch (err) {
      calendar = { synced: false, reason: /no conectado/i.test(err.message) ? 'calendar_not_connected' : 'error' };
    }

    return { ok: true, id: String(appt._id), lead: lead.name, datetime: when.toISOString(), calendar };
  }

  if (name === 'create_property') {
    if (!input?.title?.trim()) return { error: 'Falta el título de la propiedad' };
    const data = { title: input.title.trim() };
    if (input.zone)        data.zone = String(input.zone).trim();
    if (input.address)     data.address = String(input.address).trim();
    if (input.description) data.description = String(input.description).trim();
    if (input.currency)    data.currency = String(input.currency).trim().toUpperCase().slice(0, 4);
    if (PROP_OPERATIONS.includes(input.operation)) data.operation = input.operation;
    if (PROP_TYPES.includes(input.type)) data.type = input.type;
    for (const k of ['price', 'beds', 'baths', 'area']) {
      if (Number.isFinite(Number(input[k]))) data[k] = Number(input[k]);
    }
    try {
      const prop = await propsService.create(tenantId, data);
      let published = false;
      if (input.publish) {
        await togglePropertyPublished(tenantId, prop._id, true);
        published = true;
      }
      ctx.changed = true;
      return { ok: true, id: String(prop._id), title: prop.title, published };
    } catch (err) {
      return { error: err.message };
    }
  }

  if (name === 'search_properties') {
    const query = { tenantId };
    if (PROP_OPERATIONS.includes(input?.operation)) query.operation = input.operation;
    if (PROP_TYPES.includes(input?.type)) query.type = input.type;
    if (input?.query?.trim()) {
      const rx = new RegExp(escapeRegex(input.query.trim()), 'i');
      query.$or = [{ title: rx }, { zone: rx }, { address: rx }];
    }
    const props = await Property.find(query).sort({ createdAt: -1 }).limit(10)
      .select('title zone price currency operation type publishedOnPortal');
    return {
      count: props.length,
      properties: props.map(p => ({
        id: String(p._id), title: p.title, zone: p.zone || '', price: p.price || 0,
        currency: p.currency || 'USD', operation: p.operation, type: p.type,
        published: !!p.publishedOnPortal,
      })),
    };
  }

  if (name === 'set_property_published') {
    try {
      const r = await togglePropertyPublished(tenantId, input.property_id, !!input.published);
      ctx.changed = true;
      return { ok: true, id: String(r._id), published: r.publishedOnPortal };
    } catch {
      return { error: 'No encontré esa propiedad en tu cuenta' };
    }
  }

  return { error: 'Herramienta desconocida' };
}

const textOf = (resp) => resp.content.filter(b => b.type === 'text').map(b => b.text).join('').trim();

/** Answer a help question and optionally act on leads, given the recent conversation. */
export async function ask(messages = [], ctx = {}) {
  if (!env.anthropicApiKey) {
    throw new AppError('El asistente no está disponible (falta configurar la IA).', 503);
  }
  if (!ctx.tenantId) throw new AppError('Sesión inválida', 401);

  const history = (Array.isArray(messages) ? messages : [])
    .filter(m => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
    .slice(-MAX_HISTORY)
    .map(m => ({ role: m.role, content: m.content.slice(0, 2000) }));

  if (!history.length || history[history.length - 1].role !== 'user') {
    throw new AppError('Falta la pregunta del usuario', 400);
  }

  const client = getAnthropic();
  const system = buildSystemPrompt();
  const msgs = [...history];
  const toolCtx = { tenantId: ctx.tenantId, changed: false };

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model: env.aiModel,
      max_tokens: 700,
      system,
      tools: TOOLS,
      messages: msgs,
    });

    if (response.stop_reason !== 'tool_use') {
      return { reply: textOf(response) || 'No estoy seguro de eso. ¿Podés reformular?', changed: toolCtx.changed };
    }

    // Run the requested tools and feed the results back to the model.
    msgs.push({ role: 'assistant', content: response.content });
    const toolResults = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      let result;
      try {
        result = await executeTool(block.name, block.input || {}, toolCtx);
      } catch (err) {
        result = { error: err.message };
      }
      toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
    }
    msgs.push({ role: 'user', content: toolResults });
  }

  return { reply: 'Listo, hice lo que pude. ¿Necesitás algo más?', changed: toolCtx.changed };
}

export { LEAD_STAGES, STAGE_ES };
