# QA Checklist — AgentPro (por release)

El agente QA (`.claude/agents/qa.md`) recorre esta lista en cada release. Marca ✅/❌ y reporta.

## A. Automático (corre el agente)
- [ ] `npm test` pasa (suite en `test/`).
- [ ] Smoke de arranque: `MONGO_URI=dummy JWT_SECRET=dummy node --input-type=module -e "import('./src/app.js').then(m=>m.createApp())"` sin errores.
- [ ] `node --check` sobre los archivos JS tocados en el release (`git diff --name-only`).
- [ ] **Versión bumpeada**: `APP_VERSION` en `src/config/env.js` == el de `public/index.html`, y es mayor que la del release anterior.
- [ ] (Tras deploy) Health-check del deploy: `npm run healthcheck <URL>` todo ✅ y `/api/version` coincide con el `APP_VERSION` commiteado.

## B. Regresiones conocidas (verificar que siguen bien)
- [ ] **Match %** de propiedades en la ficha del lead es ≤ 100 (no 7300%). *(test automático: matching)*
- [ ] **Historial de actividad** del lead muestra solo SUS citas/ejecuciones (filtrado por `leadId`).
- [ ] **Import**: no crea duplicados (dedup por `sourceUrl` / id del aviso).
- [ ] **Portal "Activo"**: si está apagado, el portal muestra "no disponible" (404).
- [ ] **Clonar estilo**: detecta colores y abre la vista previa antes de aplicar.
- [ ] **Asistente con acciones**: crear/agendar/publicar piden confirmación y quedan scopeados al tenant.
- [ ] **Verificación de visitantes — cédula**: con el tenant verificando, la cédula NO aparece en claro (ni en la conversación/DB, ni en la respuesta de la API, ni en la UI; solo `***-***-1234`). *(tests: crypto/cedula/score/confirm/redact)*
- [ ] **Informe de verificación**: el panel escapa el texto del modelo/usuario (sin XSS) y "Confirmar visita" bajo el mínimo pide motivo si el bloqueo está activo. La búsqueda en prensa no cambia el score y respeta el cupo mensual.

## C. Flujos críticos (manual o E2E si hay DB de prueba)
- [ ] Registro → login → `/api/auth/me`.
- [ ] Crear lead → aparece en la lista; cambiar etapa.
- [ ] Crear propiedad → publicar en portal → se ve en `/portal/:slug`.
- [ ] Importar CSV (plantilla) → entran las filas; reimportar no duplica.
- [ ] Agendar cita (asistente o agenda) → aparece en Agenda; si Google Calendar conectado, sincroniza.
- [ ] Asistente de ayuda responde y ejecuta acciones de leads/propiedades.

## D. Reporte
Resumen PASS/FAIL por área (A/B/C) + lista de fallos con cómo reproducir. Si algo falla, **no marcar el release como OK**.

> Mantenimiento: cada feature nueva agrega 1 test en `test/` y 1 línea en B o C.
