# AgentPro — Roadmap / Pendientes

Estado al **2026-06-12** (v3.22.1). Lista viva: marcá lo que se vaya completando.

## 🔧 Configuración para "ir a producción" (solo cargar variables en Railway)
- [ ] **Email (Resend)** → `RESEND_API_KEY` (+ `RESEND_FROM_EMAIL`). Habilita: recuperación de contraseña por email + notificaciones.
- [ ] **Dominio propio** → `APP_BASE_URL` con tu dominio final (links canónicos, sitemap, previews, checkout).
- [ ] **Clave de recuperación** → `RESET_SECRET` (ya usada para recuperar acceso).
- [ ] **Admin** → `ADMIN_EMAILS` (ya configurado).

## 💳 Pagos (activar cuando tengas las cuentas)
- [ ] **Stripe**: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` + Price IDs por plan. (Activación automática lista.)
- [ ] **MercadoPago**: `MP_ACCESS_TOKEN` + moneda del plan = país de la cuenta (ARS/MXN…). Webhook configurado. `MP_WEBHOOK_SECRET` opcional (firma).
- [ ] **PayPal**: `PAYPAL_CLIENT_ID/SECRET`, `PAYPAL_ENV`, Plan IDs (P-…), webhook + `PAYPAL_WEBHOOK_ID` opcional (firma).
- [ ] **Yappy**: hoy solo por link manual. Pendiente: integración API con activación automática.

## 📣 Captación / Marketing
- [ ] **Meta Lead Ads**: probar con el "Lead Ads Testing Tool" (gratis) y lanzar una campaña real.
- [ ] **Píxel de Meta**: verificar con Meta Pixel Helper; usar para retargeting.
- [ ] **Google Search Console**: enviar `tudominio/sitemap.xml`.
- [ ] **Google Business Profile**: crear ficha + enlazar el portal.
- [ ] **GA4 — evento de conversión** cuando el portal captura un lead (no implementado aún).

## 🏠 Portal público (mejoras)
- [x] **Personalización Fase A** (v3.23.0): temas rápidos, clonar estilo desde URL, color secundario, oscuridad del hero.
- [x] **Personalización Fase B** (v3.24.0): modo oscuro, estilo de tarjetas, mostrar/ocultar secciones, "Sobre nosotros", "Por qué elegirnos", testimonios, horarios y redes sociales.
- [x] **Clonado robusto** (v3.25.0): lee HTML+CSS, colores hex/rgb/hsl, fuentes y logo, con vista previa antes de aplicar.
- [x] **Tipografías Google** (v3.26.0), **forma/botones/densidad** (v3.27.0), **portada/encabezado** (v3.28.0), **16 temas + reordenar secciones** (v3.29.0).
- [x] **Importación masiva por CSV** (v3.30.0): plantilla + parseo + carga masiva respetando límite de plan.
- [x] **Importación masiva — bookmarklet "modo masivo"** (v3.31.0): importa todas las fichas de una página de resultados/perfil desde el navegador del usuario (genérico, con iframe + fallback fetch).
- [x] **De-duplicación al importar** (v3.32.0): omite avisos ya importados por `sourceUrl` o por el id del aviso (vp…/ML…/número); el bookmarklet muestra "repetidas".
- [ ] **Bulk en FincaRaíz (elpais) sigue dando "0 fichas"** — pendiente: en esa página los avisos probablemente se cargan por API/cliente y no están en el HTML al hacer clic. A investigar: leer el endpoint/JSON interno o disparar scroll antes de recolectar. (Diagnóstico: correr el snippet de consola que cuenta `/aviso/` en el HTML.)
- [x] **Asistente IA con acciones — Fase 1 (leads)** (v3.33.0): crear, buscar y cambiar etapa de leads desde el chat, con confirmación previa.
- [x] **Asistente IA con acciones — Fase 2 (visitas)** (v3.34.0): agenda citas con un lead y las sube a Google Calendar (si está conectado).
- [x] **Asistente IA con acciones — Fase 3 (propiedades)** (v3.35.0): crear, buscar y publicar/despublicar propiedades en el portal desde el chat, con confirmación.
- [ ] Galería mosaico: ajustes finos (proporciones, cantidad visible).

## 🤖 IA
- [ ] Asistente del portal: probar captura de leads clasificados en producción.
- [ ] (Opcional) Recomendaciones del asistente con más contexto / filtros.

### Plan: Asistente IA con acciones (tool use / function calling)
Objetivo: que en el CRM le digas "creá un lead Juan Pérez tel 300..." o "agendá una visita el viernes 16hs con ese lead" y lo ejecute (no solo responda texto).
- **Cómo**: el endpoint del asistente del CRM pasa a Claude una lista de **tools** (JSON schema). Claude decide cuándo llamarlas y con qué argumentos; el backend ejecuta la función real y devuelve el resultado; Claude confirma en lenguaje natural.
- **Tools (fase 1)**: `create_lead`, `update_lead_stage`, `search_leads`, `create_property` (opcional), `schedule_appointment` (Google Calendar, ya integrado).
- **Seguridad**: las tools corren con el `tenantId` del usuario autenticado (nunca un id que venga del texto); acciones que cambian datos piden **confirmación** ("Voy a crear el lead Juan Pérez 300… ¿confirmás?") antes de ejecutar; rate-limit con `aiLimiter`.
- **Fases**: (1) crear/buscar/actualizar leads; (2) agendar en Calendar; (3) crear propiedades / publicar en portal; (4) acciones del portal-assistant (con más cuidado, es público).

## 🛡️ Verificación de visitantes (score de confiabilidad)
Revisión interna de confiabilidad antes de confirmar una visita. El visitante solo da nombre+cédula y **nunca** recibe el resultado. Cédula cifrada (AES-256-GCM), solo `last4` visible; informes con TTL 90 días.
- [x] **Fase 1 — base** (v3.37–3.38): modelos, crypto/HMAC, normalización de cédula PA, score puro, providers (teléfono/email/consistencia/internas), orquestador, endpoints y UI del informe.
- [x] **Fase 2 — sanciones** (v3.39): OFAC SDN + ONU consolidada (parseo + match Jaro-Winkler) + Interpol (best-effort, UA honesta, degrada a "no disponible" si bloquean) + job diario (node-cron).
- [x] **Fase 3 — chatbot** (v3.40): el bot pide nombre+cédula con consentimiento vía tool use (`request_visit`) y nunca revela el resultado.
- [x] **Fase 4 — lista negra + aviso + override** (v3.41): lista negra por tenant/global (aprobación super-admin), email al agente (sin cédula) y override auditado bajo el mínimo.
- [x] **Fase 5 — Didit (pago)** (v3.42): scaffold APAGADO (`DIDIT_ENABLED=false`) hasta confirmar la consulta sin selfie para Panamá; se registra `providerCost`.
- [x] **Fase 6 — buscar en prensa** (v3.43): web search manual de la API de Claude (`web_search_20250305`), gateada por tenant, con cupo mensual + rate-limit; **no afecta el score**.
- [x] **Toggle de configuración** (v3.44): tarjeta "Verificación de visitantes" en Equipo (solo owner).
- [x] **Revisión adversarial de seguridad + fixes** (v3.45): redacción de la cédula en los transcripts de conversación, escape XSS en el informe, Page token de Meta ya no se expone a agentes, saneo de prompt/resultados de prensa, cupo 0 = desactivado.
- [ ] **Didit en producción**: confirmar con Didit la consulta **sin selfie** para Panamá (el `pan_cedula_sib_plus` exige selfie) y recién ahí activar el provider pago.
- [ ] **(Pre-existente) `requireAdmin`**: quitar un email de `ADMIN_EMAILS` no revoca al super-admin hasta que vence el JWT (hasta 24 h, es un OR con el flag `isAdmin` del token). Evaluar exigir también la membresía actual.
- [ ] **Runtime**: setear `VERIFICATION_ENC_KEY` y `VERIFICATION_HASH_KEY` en Railway y en `.env` local; activar `verification.enabled` por tenant desde el panel.

## 🔒 Seguridad (hecho en v3.20–3.21; queda verificar/configurar)
- [x] SSRF guard en import, rate limiting, escape regex/XSS, CSP, CORS, firmas de webhook (gated).
- [ ] **Verificar el CSP en navegador** (que CRM/portal/mapa/pagos carguen ok tras el deploy).

## 🧪 QA / Testing
- [x] **Agente QA por release** (v3.36.0): `.claude/agents/qa.md` (invocá "corré el QA"). Corre la suite, smoke de arranque, chequea bump de versión, health-check del deploy (`npm run healthcheck <URL>`) y recorre `docs/QA-CHECKLIST.md`; entrega reporte PASS/FAIL.
- [x] **Suite mínima automatizada** (v3.36.0): `test/` con `npm test` (boot, matching 0-100, parseo/dedup de import, SSRF). 11 tests verdes.
- [ ] (Opcional) E2E con DB de prueba + CI en GitHub Actions (hoy: QA manual a pedido + health-check de solo-lectura al deploy).
- [ ] (Mantenimiento) Cada feature nueva: sumar 1 test en `test/` + 1 línea en `docs/QA-CHECKLIST.md`.

## 🧹 Deuda técnica
- [ ] **Refactor de `public/index.html`** (~7.000 líneas) en módulos. Diferido: estructural, necesita pruebas en navegador (no es seguridad).
- [ ] Ampliar cobertura de tests (hoy: suite mínima en `test/`).
- [ ] **Exportar propiedades a CSV** (no existe): botón simétrico al "Importar CSV" para bajar el inventario a una planilla.
