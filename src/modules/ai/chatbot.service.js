import { getAnthropic } from '../../config/anthropic.js';
import { env } from '../../config/env.js';
import { AppError } from '../../utils/AppError.js';
import { Property } from '../../models/Property.js';
import * as appointmentsService from '../appointments/appointments.service.js';

const MAX_TOOL_ROUNDS = 5;
const NEUTRAL_REPLY = '¡Gracias! Un asesor te confirma la visita en breve.';

// El prompt se arma según si el tenant tiene verificación activa. Cuando está activa, el
// bot pide nombre + cédula (de a uno) con consentimiento y NUNCA revela el resultado.
function buildSystemPrompt(ctx) {
  let p = `Eres un asistente inmobiliario virtual para una agencia.
Eres amable, profesional y conciso. Tu objetivo es calificar al prospecto (qué busca, presupuesto, urgencia) y, cuando corresponda, agendar una visita con un agente.

Reglas:
- Responde en el mismo idioma que el usuario (español o inglés).
- Haz máximo UNA pregunta por mensaje.
- Respuestas cortas (máximo 3 oraciones).
- Nunca inventes propiedades o precios específicos.`;

  if (ctx?.verification?.enabled) {
    const consent = (ctx.verification.consentText || '').trim()
      || 'Para coordinar tu visita necesito tu nombre completo y cédula. Los usamos para validar la cita según nuestra política de privacidad.';
    p += `
- Para agendar una visita, pedí de a UNA pregunta por mensaje: (1) nombre completo, (2) cédula, (3) fecha y hora.
- Al pedir la cédula, incluí exactamente este texto: "${consent}"
- Cuando tengas nombre completo, cédula y fecha/hora, llamá a la herramienta request_visit.
- NUNCA le comuniques al visitante ningún resultado, score ni estado de la verificación. Tras agendar, respondé algo neutro como: "${NEUTRAL_REPLY}"`;
  } else {
    p += `
- Si ya tenés zona, presupuesto e intención, ofrecé agendar una visita: pedí fecha y hora (y el nombre si lo querés) y llamá a request_visit.`;
  }
  return p;
}

const TOOLS = [
  {
    name: 'request_visit',
    description: 'Agenda una visita del prospecto a una propiedad. Llamá solo cuando tengas los datos requeridos según las reglas. El resultado de la verificación NO se comunica al visitante.',
    input_schema: {
      type: 'object',
      properties: {
        full_name:   { type: 'string', description: 'Nombre legal completo del visitante' },
        national_id: { type: 'string', description: 'Cédula panameña del visitante' },
        datetime:    { type: 'string', description: 'Fecha y hora en ISO 8601 con offset, ej 2026-06-19T16:00:00-05:00' },
        property_id: { type: 'string', description: 'ID de la propiedad (opcional)' },
      },
      required: ['datetime'],
    },
  },
];

// Ejecuta request_visit SIEMPRE scopeado al tenant/lead del ctx (nunca ids del texto del modelo).
async function executeRequestVisit(input, ctx) {
  if (!ctx?.tenantId || !ctx?.leadId) return { error: 'Falta contexto de la conversación' };
  const when = new Date(input.datetime);
  if (Number.isNaN(when.getTime())) return { error: 'La fecha/hora no es válida' };

  let propertyId;
  if (input.property_id) {
    const prop = await Property.findOne({ _id: input.property_id, tenantId: ctx.tenantId }).select('_id').lean().catch(() => null);
    if (prop) propertyId = prop._id;
  }

  // appointments.create guarda la cédula cifrada en el lead y dispara la verificación async.
  await appointmentsService.create(ctx.tenantId, {
    leadId: ctx.leadId,
    datetime: when,
    propertyId,
    nationalId: input.national_id,
    fullName: input.full_name,
  });

  // Resultado NEUTRO hacia el modelo: nada de score ni verificación.
  return { ok: true, scheduled_for: when.toISOString(), reminder: 'Respondé algo neutro; no menciones verificación ni score al visitante.' };
}

function textOf(resp) {
  return (resp.content || []).filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

/**
 * Genera la respuesta del chatbot. Corre un loop de tool use internamente, pero SIEMPRE
 * devuelve un string (el esquema de Conversation.messages solo guarda texto).
 * @param {Array} conversationHistory  mensajes previos [{role, content}]
 * @param {string} incomingMessage     último mensaje del usuario
 * @param {object} ctx                 { tenantId, leadId, displayName, verification }
 */
export async function generateChatbotReply(conversationHistory, incomingMessage, ctx = {}) {
  const client = getAnthropic();
  const system = buildSystemPrompt(ctx);
  const msgs = [
    ...conversationHistory.map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: incomingMessage },
  ];

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    const response = await client.messages.create({
      model: env.aiModel,
      max_tokens: 400,
      system,
      tools: TOOLS,
      messages: msgs,
    });

    if (response.stop_reason !== 'tool_use') {
      const text = textOf(response);
      if (!text) throw new AppError('Empty chatbot response', 502);
      return text;
    }

    // Re-inyecta los bloques del asistente y ejecuta cada tool.
    msgs.push({ role: 'assistant', content: response.content });
    const toolResults = [];
    for (const block of response.content) {
      if (block.type !== 'tool_use') continue;
      let result;
      try {
        result = block.name === 'request_visit'
          ? await executeRequestVisit(block.input || {}, ctx)
          : { error: `Herramienta desconocida: ${block.name}` };
      } catch (err) {
        result = { error: err.message };
      }
      toolResults.push({ type: 'tool_result', tool_use_id: block.id, content: JSON.stringify(result) });
    }
    msgs.push({ role: 'user', content: toolResults });
  }

  // Si se agotaron los rounds (raro), respuesta neutra.
  return NEUTRAL_REPLY;
}
