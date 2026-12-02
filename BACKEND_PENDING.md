# Backend Pending Board

Este board define lo pendiente de backend para soportar primero los **jobs batch normales**. No mezclar estos dominios:

- **Batch jobs**: archivos pregrabados de audio/video enviados a Speechmatics Batch.
- **Job realtime events via Centrifugo**: notificaciones internas para que FE se entere de cambios de jobs batch sin depender solo de polling.
- **Speechmatics Realtime dashboard**: transcripcion en vivo desde `/dashboard/realtime`; se hara despues de cerrar batch jobs.

## Decisiones actuales · 2026-11-26

- **Seguimiento del 27 de noviembre de 2026.** Los videos MP4 pueden llegar con `durationSeconds: 0`. El cálculo para videos nuevos y la decisión sobre los históricos quedaron para revisión de César en BE-109. La presentación de duraciones desconocidas se sigue en FE-MD-002. [Tablero del backend](https://github.com/cedaesca/transcriptor/blob/b4a33e0/docs/BACKEND_PENDING.md#be-109--duración-de-videos-mp4) · [Tablero del frontend](FRONTEND_PENDING.md#fe-md-002--duración-desconocida-en-listado-y-detalle)
- **Seguimiento del 2 de diciembre de 2026.** BE-107 está entregado y el frontend consume `media-url`. Quedan la verificación del almacenamiento en staging y la prueba con archivos reales. En Centrifugo queda verificar la publicación autenticada, el polling por separado, un solo aviso por transición y el origen de desarrollo `http://localhost:4200`. Para el micrófono, BE-501 conserva dos propuestas por acordar con César, relay propio o conexión directa con JWT temporal de Speechmatics.

- `retry failed job` queda fuera de scope por ahora. No hay valor claro ni contrato simple con Speechmatics. Si un job falla, se revisara mas adelante si conviene crear un job nuevo desde el archivo/config original, pero no se implementa endpoint retry ahora.
- Summarization y translation de Speechmatics Batch ya fueron entregados por backend con validacion. FE ya envia configuracion opcional y renderiza `summary`, `translations` y errores si backend los devuelve.
- Backend ya soporta media de audio y video en `POST /api/transcription/create-job`, manteniendo el campo multipart `audioFile`.
- Transcript editado persistente ya fue entregado como JSONB en `editedTranscript`. Decision actual: guardar estructura Speechmatics `results[]`, no texto plano, sin historial/version wrapper por ahora.
- FE ya implemento editor tokenizado persistente sobre `results[]`. Backend ya documento `media-url` para reproducir audio/video original en listado y detalle, y sincronizar highlight por palabra en detalle.
- Roles/admin aun no existen en contrato FE. Un rol admin aporta valor si el producto necesita operacion/soporte/auditoria multiusuario; no es imprescindible para el flujo self-service basico.
- La vista actual de perfil usa el backend existente. BE-601 está planificado para sincronizar Configuración. Profile ya consume `/api/user/profile`; Settings son preferencias locales por ahora.

## Speechmatics Docs Relevantes

- Batch quickstart, audio/video pregrabado: https://docs.speechmatics.com/speech-to-text/batch/quickstart
- Batch input, formatos soportados y config schema: https://docs.speechmatics.com/speech-to-text/batch/input
- Batch limits, archivo directo menor a 1GB y retencion 7 dias: https://docs.speechmatics.com/speech-to-text/batch/limits
- Batch create job API: https://docs.speechmatics.com/api-ref/batch/create-a-new-job
- Separación de hablantes en Batch: https://docs.speechmatics.com/speech-to-text/batch/batch-diarization
- Batch get transcript API: https://docs.speechmatics.com/api-ref/batch/get-the-transcript-for-a-transcription-job
- Speechmatics notifications: https://docs.speechmatics.com/speech-to-text/batch/notifications
- Summarization: https://docs.speechmatics.com/speech-to-text/batch/speech-intelligence/summarization
- Translation: https://docs.speechmatics.com/speech-to-text/features/translation
- Languages: https://docs.speechmatics.com/speech-to-text/languages
- Models (`model` reemplaza `operating_point`): https://docs.speechmatics.com/speech-to-text/models
- Realtime WebSocket API, para fase posterior: https://docs.speechmatics.com/api-ref/realtime-transcription-websocket
- Realtime quickstart: https://docs.speechmatics.com/speech-to-text/realtime/quickstart
- Realtime input/audio format: https://docs.speechmatics.com/speech-to-text/realtime/input
- Realtime output/latency/partials: https://docs.speechmatics.com/speech-to-text/realtime/output
- Temporary keys para browser realtime, fase posterior: https://docs.speechmatics.com/get-started/authentication#temporary-keys

## Frontend Actual

FE consume actualmente:

- `POST /api/transcription/create-job`
- `GET /api/transcription/{userId}/jobs`
- `GET /api/transcription/jobs/{jobId}`
- `GET /api/transcription/jobs/{referenceId}/transcript`
- `DELETE /api/transcription/jobs/{jobId}`
- `PATCH /api/transcription/jobs/{jobId}`
- `POST /api/transcription/jobs/{jobId}/cancel`
- `PUT /api/transcription/jobs/{jobId}/edited-transcript`
- `POST /api/realtime/token`

- `GET /api/transcription/jobs/{jobId}/media-url` en la implementación de reproducción

FE necesita proximamente:

- endpoints admin para listar/ver jobs de todos los usuarios si se decide implementar rol admin
- `GET /api/transcription/realtime/config`, `POST /api/transcription/realtime/session` y `WS /api/transcription/realtime/stream?token=...` para Speechmatics Realtime real via backend relay

FE tambien consume auth/profile fuera de este board:

- `/api/auth/*`
- `/api/user/profile`

## No Backend Nuevo Por Ahora

- `Profile`: read-only, ya usa `/api/user/profile`.
- `Settings`: `batchDefaults`, `editorDefaults` y `realtimeDefaults` viven en localStorage.
- Presets frontend pueden empezar locales.
- UI primitives (`app-button`, `app-input`, `app-select`, `app-modal`, toast) no requieren backend.

---

## EPIC A: Batch Job Core

### BE-101 - Get single job endpoint
- Priority: `P0`
- Status: `Delivered / consumed by FE`
- Endpoint:
  - `GET /api/transcription/jobs/{jobId}`
- Acceptance Criteria:
  - devuelve `TranscriptionJob` completo (`metadata`, `statusId`, `errorMessage`, timestamps)
  - ownership validado
  - `404` si no existe

### BE-102 - Delete job endpoint
- Priority: `P0`
- Status: `Delivered / consumed by FE`
- Endpoint:
  - `DELETE /api/transcription/jobs/{jobId}`
- Acceptance Criteria:
  - soft delete con `deletedAt` o equivalente
  - no aparece en `GET /api/transcription/{userId}/jobs`
  - `404` para no existe/no pertenece al usuario
  - publica evento `job.deleted` cuando Centrifugo este operativo

### BE-103 - Update title endpoint
- Priority: `P0`
- Status: `Delivered / consumed by FE`
- Endpoint:
  - `PATCH /api/transcription/jobs/{jobId}`
- Request:
```json
{ "title": "Nuevo titulo" }
```
- Acceptance Criteria:
  - persiste titulo
  - valida ownership
  - `400` si titulo vacio
  - publica evento `job.updated` cuando Centrifugo este operativo

### BE-104 - Cancel pending job endpoint
- Priority: `P1`
- Status: `Delivered / consumed by FE detail`
- Endpoint:
  - `POST /api/transcription/jobs/{jobId}/cancel`
- Acceptance Criteria:
  - solo aplica a `PENDING_STATUS = 2`
  - refleja estado final `CANCELED_STATUS = 5`
  - publica eventos `job.updated` y `job.canceled` cuando Centrifugo este operativo

### BE-105 - Accept audio and video media uploads
- Priority: `P0`
- Status: `Delivered`
- Docs:
  - Supported formats: https://docs.speechmatics.com/speech-to-text/batch/input#supported-file-types
  - Batch limits: https://docs.speechmatics.com/speech-to-text/batch/limits#file-size-limits
- Current FE state:
  - FE ya acepta audio/video manteniendo multipart field `audioFile`.
  - FE valida actualmente extensiones oficiales Speechmatics Batch: `wav`, `mp3`, `aac`, `ogg`, `mpeg`, `amr`, `m4a`, `mp4`, `flac`.
  - FE usa limite `500 MB` y copy de audio/video.
- Delivered:
  - acepta audio/video manteniendo el campo multipart `audioFile`
  - limite backend: `500 MB`
  - guarda en `metadata`: `mediaType`, `mimeType`, `extension`
  - formato invalido devuelve `400` con mensaje `Invalid file type. Only audio and video files are allowed.`
- Follow-up / consistency:
  - `500 MB` es limite actual de nuestra aplicacion/backend; Speechmatics Batch permite upload directo para archivos menores a `1 GB` segun docs. Ver `BE-108` para decidir si conviene alinear el limite.
  - backend acepta audio `wav`, `mp3`, `aac`, `ogg`, `mpeg`, `amr`, `m4a`, `flac`, `webm` y video `mp4`, `mov`, `mpeg`. El frontend ya admite WebM y MOV.
- Acceptance Criteria:
  - se puede crear job con `mp4` con audio valido
  - errores de formato no soportado devuelven `400` con mensaje legible
  - jobs de video aparecen igual en listado/detalle
  - no se rompe create-job actual con audio

### BE-107 - Serve original media for playback in list and detail
- Priority: `P0`
- Status: `Entregado / consumido por el frontend`
- Frontend dependency:
  - `FE-MD-001`
- Why:
  - FE solo recibe `filePath?: string`, que no debe asumirse publico ni reproducible.
  - Para reproducir el archivo original en listado/detalle y hacer seek por palabra en detalle, el navegador necesita una URL compatible con `<audio>`/`<video>`.
  - El highlight por palabra usa timestamps ya persistidos en `metadata.results` / `editedTranscript.results`, pero requiere reproducir el mismo media original.
- Preferred endpoint:
  - `GET /api/transcription/jobs/{jobId}/media-url`
- Response sugerida:
```json
{
  "mediaUrl": "https://storage.example.com/signed-url",
  "expiresIn": 900,
  "mediaType": "audio",
  "mimeType": "audio/mpeg"
}
```
- Delivered behavior:
  - valida ownership/autorizacion del job
  - genera URL temporal para R2 o proxy local con token en query string; diferencia invisible para FE
  - URL temporal expira en `900s` / 15 min
  - devuelve `Content-Type` correcto (`audio/*` o `video/*`)
  - soporta seek mediante `Range` / `206`
  - no expone paths internos del servidor/storage
  - `mediaUrl` no necesita headers; FE la usa directo en `<audio>`/`<video>` y no debe loguearla
  - devuelve `404` si no existe/no pertenece al usuario
  - devuelve `410` si el job no tiene media guardado o el archivo se perdio; FE debe tratarlo como estado normal del historico viejo y ocultar player
- Acceptance Criteria:
  - listado FE puede renderizar player compacto o boton reproducir con la URL temporal
  - detalle FE puede renderizar `<audio controls>` o `<video controls>` sin manejar headers custom
  - FE pide la URL en el momento del play, no al montar/listar todas las filas
  - FE renueva URL y reintenta una vez si el media element falla por URL expirada/red
  - seek funciona en navegador desktop/mobile
  - videos `mp4` creados por `BE-105` se reproducen si el codec es compatible con browser
  - audios existentes siguen reproduciendose
  - no se rompe la seguridad de ownership

### BE-108 - Align upload size limit with Speechmatics
- Priority: `P1`
- Status: `Ready / decision needed`
- Docs:
  - Batch limits: https://docs.speechmatics.com/speech-to-text/batch/limits#file-size-limits
- Context:
  - limite actual backend/frontend: `500 MB`
  - Speechmatics Batch permite upload directo de archivos menores a `1 GB`
  - FE solo replica el limite backend para validar antes de enviar y mostrar feedback correcto
- Decision options:
  - mantener `500 MB` si nuestra infraestructura/proxy/storage/timeouts lo justifican
  - subir a `< 1 GB` para alinear con Speechmatics si backend soporta multipart streaming y no carga archivos completos en memoria
- Backend checks before raising limit:
  - reverse proxy / nginx body size
  - multipart parser y memoria
  - timeouts de request/upload
  - storage disponible
  - estrategia de subida a Speechmatics o storage intermedio
  - errores `413 Payload Too Large` consistentes
- Acceptance Criteria if raised:
  - backend documenta nuevo limite efectivo
  - create-job acepta archivo valido cercano al nuevo limite sin OOM/timeouts esperables
  - error por exceso de tamano devuelve `413` o `400` con mensaje claro
  - FE actualiza limite y copy para coincidir con backend

### BE-106 - Persist Speechmatics enriched transcript JSON
- Priority: `P0`
- Status: `Delivered`
- Docs:
  - Get transcript: https://docs.speechmatics.com/api-ref/batch/get-the-transcript-for-a-transcription-job
  - Batch retention: https://docs.speechmatics.com/speech-to-text/batch/limits#data-retention-limits
- Why:
  - Speechmatics retiene audio/transcripts/config por 7 dias. Para historial confiable, backend debe persistir el resultado enriquecido.
- Delivered:
  - transcript se sirve desde DB (`metadata`)
  - se preserva JSON-v2 enriquecido: `format`, `job`, `metadata`, `results`, `translations`, `summary`, `sentiment_analysis`, `topics`, `chapters`, `audio_events`, errores de translation/summarization
  - `processingCompletedAt` se setea cuando job termina en `DONE` o `FAILED`, ademas de `CANCELED`
- Acceptance Criteria:
  - un transcript sigue disponible luego del periodo de retencion de Speechmatics
  - summary/translations/errors no se pierden
  - detalle FE puede renderizar transcript, summary y translations desde backend

---

## EPIC B: Speechmatics Batch Intelligence

### BE-204 · Diarización de hablantes en Batch

**Postergado al final del roadmap con FE-NT-005 · 1 de diciembre de 2026.** El equipo de frontend comprobó en el repositorio de backend que el controlador conserva el JSON de `config` y el servicio reenvía `transcription_config` a Speechmatics. El tipo de solicitud `JobConfig` aún carece del campo y el controlador no lo valida. Falta comprobar el flujo desplegado con un trabajo nuevo.

- Tipar y validar `transcription_config.diarization` como campo opcional. Para la primera integración, aceptar `none` y `speaker`, mantener la compatibilidad cuando se omite y devolver `400` para valores fuera del contrato.
- Verificar en staging que un archivo con dos voces y `diarization: "speaker"` conserva la configuración y las etiquetas por palabra en el resultado que recibe el frontend. Comprobar también un trabajo que omite el campo.
- La opción de carga y la presentación de `UU` se siguen en [FE-NT-005](FRONTEND_PENDING.md#fe-nt-005--separar-hablantes-en-archivos). Los trabajos históricos con `UU` requieren reprocesar el audio para obtener una nueva atribución.

### BE-201 - Implement summarization_config passthrough
- Priority: `P0`
- Status: `Delivered`
- Docs:
  - Summarization: https://docs.speechmatics.com/speech-to-text/batch/speech-intelligence/summarization
  - Batch config schema: https://docs.speechmatics.com/speech-to-text/batch/input#job-configuration-options
- FE current request example:
```json
{
  "type": "transcription",
  "transcription_config": {
    "language": "en",
    "operating_point": "enhanced"
  },
  "summarization_config": {
    "content_type": "auto",
    "summary_length": "brief",
    "summary_type": "bullets"
  }
}
```
- Delivered:
  - acepta y reenvia `summarization_config`
  - valida `content_type`, `summary_length`, `summary_type`
  - `summarization_config: {}` funciona con defaults de Speechmatics
  - persiste `summary.content` y `summarization_errors[]` dentro del JSON-v2
- Acceptance Criteria:
  - create-job con summarization genera transcript con `summary.content` cuando Speechmatics lo devuelve
  - si Speechmatics devuelve `summarization_errors`, backend los preserva
  - FE renderiza el resumen en detalle sin cambios adicionales

### BE-202 - Implement translation_config passthrough
- Priority: `P0`
- Status: `Delivered`
- Docs:
  - Translation: https://docs.speechmatics.com/speech-to-text/features/translation
  - Languages: https://docs.speechmatics.com/speech-to-text/languages
- FE current request example:
```json
{
  "type": "transcription",
  "transcription_config": {
    "language": "en",
    "operating_point": "enhanced"
  },
  "translation_config": {
    "target_languages": ["es", "de"]
  }
}
```
- Delivered:
  - acepta y reenvia `translation_config`
  - valida `target_languages` requerido, array no vacio, maximo 5
  - valida `enable_partials` opcional como booleano si esta presente
  - persiste `translations` y `translation_errors[]` dentro del JSON-v2
- Acceptance Criteria:
  - create-job con translation genera `translations` por idioma cuando Speechmatics lo devuelve
  - si hay error de traduccion parcial, el job puede completarse y FE puede mostrar el error especifico
  - FE renderiza traducciones en detalle sin cambios adicionales

### BE-203 - Use Speechmatics model field, keep FE compatibility
- Priority: `P0`
- Status: `Delivered`
- Docs:
  - Models: https://docs.speechmatics.com/speech-to-text/models
  - Batch config schema: https://docs.speechmatics.com/speech-to-text/batch/input#job-configuration-options
- Context:
  - Speechmatics marca `operating_point` como deprecated y recomienda `model`.
  - FE actual todavia envia `transcription_config.operating_point`.
- Delivered:
  - acepta `operating_point` legacy y `model`
  - si FE envia ambos, `operating_point` tiene prioridad por compatibilidad
  - backend envia siempre `model` a Speechmatics
  - valores aceptados: `enhanced`, `standard`, `melia-1`
- Frontend note:
  - FE no debe exponer `melia-1` en el selector normal todavia. `melia-1` requiere `language: "multi"`, solo Batch, no Realtime, no confidence scores y no Speech Intelligence segun docs actuales.
- Acceptance Criteria:
  - no se rompe FE actual
  - jobs nuevos usan `model` contra Speechmatics
  - Swagger/OpenAPI documenta compatibilidad temporal

---

## EPIC C: Edited Transcript Persistence

### BE-301 - Save edited transcript endpoint
- Priority: `P0`
- Status: `Delivered`
- Frontend references:
  - `FE-ED-002`
  - TODO en `src/app/features/dashboard/pages/transcription-detail/transcription-detail.ts`
  - TODO en `src/app/core/services/transcription-draft/transcription-draft.ts`
- Endpoint:
  - `PUT /api/transcription/jobs/{jobId}/edited-transcript`
- Request:
```json
{
  "editedTranscript": {
    "results": []
  }
}
```
- Delivered:
  - persiste `editedTranscript` como JSONB separado de `metadata`
  - valida ownership via usuario autenticado
  - mantiene original intacto en `metadata`
  - sin evento realtime; FE refresca/actualiza tras guardar
  - maneja race con soft-delete retornando `404`
- Product decision:
  - no usar wrapper versionado por ahora
  - no implementar historial de cambios ahora
  - no resolver conflictos avanzados de dos pestanas/dispositivos ahora
  - FE debe enviar estructura Speechmatics `results[]`, no texto plano
- Acceptance Criteria:
  - original sigue disponible
  - edited transcript se puede guardar desde cualquier navegador
  - respuesta devuelve estado guardado y timestamp

### BE-302 - Read edited transcript in detail
- Priority: `P0`
- Status: `Delivered`
- Implementado:
  - `GET /api/transcription/jobs/{jobId}` devuelve `editedTranscript` y `updatedAt` dentro de `data`
  - `editedTranscript` es `jsonb | null`
  - `metadata` conserva el transcript original Speechmatics intacto
- Acceptance Criteria:
  - FE puede hidratar editable sin depender de localStorage
  - original y editable quedan diferenciados
  - FE puede comparar timestamps si en el futuro se decide resolver conflictos, pero no es scope actual

---

## EPIC D: Job Realtime Events With Centrifugo

### BE-401 - Fix Centrifugo production Origin allowlist
- Priority: `P0`
- Estado observado el 2026-11-26: el handshake público devolvió `101` con `https://transcriptor.space` y `https://www.transcriptor.space`, y `403` con `http://localhost:4200`.
- Pendiente: revisar el origen de desarrollo y validar token, suscripción y publicación con una sesión autenticada.
- Required origins:
  - `https://transcriptor.space`
  - `https://www.transcriptor.space`
  - `http://localhost:4200`
  - `http://127.0.0.1:4200`
- Validation:
  - handshake con `Origin: https://transcriptor.space` debe devolver `101 Switching Protocols`
  - frontend debe loguear conexion y suscripcion sin error de transporte

### BE-402 - Realtime token endpoint for Centrifugo job events
- Priority: `P0`
- Status: `Delivered / consumed by FE`
- Endpoint:
  - `POST /api/realtime/token`
- Acceptance Criteria:
  - token valido para conectar a Centrifugo
  - subject/token asociado al mismo `userId` usado por frontend
  - expiracion corta y refresh compatible con cliente Centrifuge
  - solo usuario autenticado

### BE-403 - Publish job events to user channel
- Priority: `P0`
- Status: `Publicación implementada en código / entrega autenticada pendiente de verificar`
- Channel:
  - `user#<userId>`
- Event envelope esperado:
```json
{
  "type": "transcription.completed",
  "data": { "jobId": "...", "transcriptionId": "...", "title": "..." }
}
```
- Eventos esperados:
  - `transcription.completed` con `data: { jobId, transcriptionId, title }`
  - `transcription.failed` con `data: { jobId, transcriptionId, status, title }`
  - `job.updated` con `data: { jobId, title }` o `data: { jobId, statusId }`
  - `job.deleted` con `data: { jobId }`
  - `job.canceled` con `data: { jobId, title }`
- Acceptance Criteria:
  - publica al canal exacto `user#<userId>`
  - FE recibe `[Realtime] publication raw` al completar/fallar/cancelar/eliminar jobs
  - eventos se publican despues de persistir cambios de estado

### BE-404 - Speechmatics notification callback ingestion
- Priority: `P0`
- Status: `Ready if backend does not already have equivalent worker/polling`
- Docs:
  - Notifications: https://docs.speechmatics.com/speech-to-text/batch/notifications
- Why:
  - Speechmatics recomienda notifications para estado en produccion en lugar de polling frecuente.
  - Backend puede recibir finalizacion/error, persistir transcript enriquecido y publicar Centrifugo.
- Backend work:
  - agregar `notification_config` al job enviado a Speechmatics
  - exponer endpoint backend para recibir callback de Speechmatics
  - autenticar callback con `auth_headers` propio del backend
  - procesar query params `id` y `status`
  - solicitar/recibir `transcript.json-v2` segun estrategia elegida
  - persistir job status y enriched transcript
  - publicar evento Centrifugo correspondiente
- Acceptance Criteria:
  - job completado en Speechmatics actualiza estado backend sin polling manual del FE
  - callback fallido no pierde transcript; backend puede recuperar por API si hace falta
  - eventos `completed/failed` llegan al canal de usuario cuando Centrifugo este operativo

---

## EPIC E: Speechmatics Realtime Dashboard Backend

El contrato y los límites siguientes son referencias para la integración. En la copia local de `master` no se encontraron las rutas de configuración, sesión o stream. El 2026-11-26, `GET https://api.transcriptor.space/api/transcription/realtime/config` sin credenciales devolvió `404`. Falta identificar la rama o despliegue y verificar una sesión real.

### BE-501 - Realtime config/session endpoints and WebSocket relay
- Priority: `P2`
- Status: `Propuesta de relay del frontend / arquitectura pendiente de acuerdo con backend`
- Docs:
  - Quickstart: https://docs.speechmatics.com/speech-to-text/realtime/quickstart
  - Realtime API: https://docs.speechmatics.com/api-ref/realtime-transcription-websocket
  - Temporary keys: https://docs.speechmatics.com/get-started/authentication#temporary-keys
  - Input: https://docs.speechmatics.com/speech-to-text/realtime/input
  - Output: https://docs.speechmatics.com/speech-to-text/realtime/output
- Description:
  - endpoint distinto a Centrifugo. Sirve para que `/dashboard/realtime` conecte a nuestro backend por WebSocket y el backend relaye contra Speechmatics.
  - FE no recibe credenciales de Speechmatics ni temporary keys del proveedor.
  - `POST /api/transcription/realtime/token` queda obsoleto y debe dar `404`.
- Endpoints:
  - `GET /api/transcription/realtime/config`
  - `POST /api/transcription/realtime/session`
  - `WS /api/transcription/realtime/stream?token=...`
- Config response:
```json
{
  "statusCode": 200,
  "message": "OK",
  "data": {
    "regions": ["eu", "us"],
    "languages": ["ar", "en", "es"],
    "models": ["standard", "enhanced"],
    "diarization": ["none", "speaker", "channel"],
    "maxDelayModes": ["flexible", "fixed"],
    "maxDelay": { "min": 0.7, "max": 4 },
    "defaults": {
      "region": "eu",
      "model": "standard",
      "max_delay": 4,
      "max_delay_mode": "flexible",
      "enable_partials": false,
      "diarization": "none"
    },
    "sessionTokenTtlSeconds": 60,
    "maxConcurrentSessions": 2,
    "maxSessionDurationMs": 7200000,
    "streamPath": "/api/transcription/realtime/stream",
    "translationSupported": false
  }
}
```
- Session request:
```json
{
  "region": "eu",
  "transcriptionConfig": {
    "language": "es",
    "model": "enhanced",
    "enable_partials": true
  }
}
```
- Session response:
```json
{
  "statusCode": 200,
  "message": "OK",
  "data": {
    "wsUrl": "wss://api.transcriptor.space/api/transcription/realtime/stream?token=...",
    "expiresIn": 60,
    "region": "eu",
    "transcriptionConfig": {
      "language": "es",
      "model": "enhanced",
      "max_delay": 4,
      "max_delay_mode": "flexible",
      "enable_partials": true,
      "diarization": "none"
    },
    "sessionId": "uuid"
  }
}
```
- Comportamiento previsto:
  - `wsUrl` apunta a nuestra API, ya trae token en query string y no necesita headers custom
  - `wsUrl` es de un solo uso; para reconectar FE debe pedir otra session
  - `expiresIn` es TTL del handshake, no de la sesion abierta
  - proxy relaya el protocolo Speechmatics sin modificar: FE manda `StartRecognition`, audio binario y recibe `AddPartialTranscript`/`AddTranscript`
  - `sessionId` sirve para debugging y logs backend
- Acceptance Criteria:
  - FE puede construir selectores desde `/realtime/config`
  - FE puede crear sesion con `/realtime/session`
  - FE puede abrir `new WebSocket(data.wsUrl)` dentro de 60s
  - FE envia `StartRecognition` usando `transcriptionConfig` devuelto por backend sin modificar
  - auth validado
  - rate limit por usuario
  - API key larga nunca se expone al cliente
  - `401/403` si usuario no esta autenticado/autorizado
  - errores de Speechmatics se traducen a mensaje backend legible sin filtrar secrets

### BE-504 - Realtime session config policy
- Priority: `P2`
- Status: `Política prevista / aplicación por el relay sin verificar`
- Why:
  - FE enviara configuracion de `StartRecognition`, pero backend debe decidir que opciones permite para proteger costo y compatibilidad.
- Config values from docs:
  - `transcription_config.language` requerido
  - `language`: catalogo Speechmatics sin `auto`
  - `model`: `standard`, `enhanced`; `melia-1` fuera del MVP Realtime normal
  - `max_delay`: permitido `0.7-4`, default Speechmatics `4`
  - `max_delay_mode`: `flexible` o `fixed`, default `flexible`
  - `enable_partials`: default `false`, FE puede pedir `true`
  - `diarization`: `none`, `speaker`, `channel`; `channel_and_speaker` fuera del MVP
  - `translation_config` existe en Realtime, pero `translationSupported: false`; si FE lo manda, backend cierra con `4400`
- Acceptance Criteria:
  - backend documenta configuracion permitida para FE
  - proxy valida `StartRecognition` antes de reenviar a Speechmatics
  - config fuera de policy cierra WebSocket con `4400` y reason claro

### BE-503 - Realtime usage and session authorization guardrails
- Priority: `P2`
- Status: `Límites previstos / aplicación por el relay sin verificar`
- Why:
  - Speechmatics Realtime consume recursos en vivo; no conviene exponer tokens sin control.
- Scope:
  - rate limit: mas de 10 sesiones en 15 minutos devuelve `429` con `Retry-After`
  - maximo 2 sesiones simultaneas por usuario; tercera conexion rechazada con `429` en upgrade o `4429` en close
  - token de `wsUrl` un solo uso y TTL handshake 60s
  - max session duration 2h, cierre `4408`
  - inactividad sin audio 5 min, cierre `4409`
  - ping de protocolo cada 30s para evitar timeout Cloudflare de 100s sin trafico
  - logs por `sessionId`
- Speechmatics behavior to consider:
  - el servidor puede emitir `Info.concurrent_session_usage`
  - errores/cierres relevantes: `quota_exceeded` (`4005`), `job_error` (`4013`), `internal_error` (`1011`)
  - cliente debe reintentar solo con backoff 5-10s para esos casos recomendados por docs
  - deploys/backend restarts cortan sesiones con `1006`; FE debe conservar finales recibidos y ofrecer reanudar con nueva session
- Acceptance Criteria:
  - no se pueden pedir tokens ilimitados en loop sin limite
  - backend puede diagnosticar errores de emision de token realtime

### BE-502 - Persist realtime session result
- Priority: `P3`
- Status: `Backlog`
- Description:
  - guardar resultado final de una sesion Speechmatics Realtime como job historico interno.
- Notes:
  - No es requerido para el MVP de transcripcion en vivo si solo se muestra texto en pantalla.
  - Si producto quiere historial, backend necesita endpoint separado para que FE suba finales acumulados/resultados al cerrar sesion.

---

## EPIC F: Roles And Admin Operations

### BE-801 - Add user roles to auth/profile contract
- Priority: `P1`
- Status: `Product decision / Ready if admin is approved`
- Product value:
  - aporta valor si necesitamos soporte operativo, auditoria, debugging de jobs de clientes, gestion interna o demo/admin dashboard.
  - no aporta mucho al MVP self-service si cada usuario solo gestiona sus propias transcripciones y no hay equipo operativo.
- Recommended decision:
  - implementar `admin` si el equipo necesita ver jobs de todos los usuarios para soporte y control de operaciones.
  - mantener simple: roles `user` y `admin`; evitar permisos granulares hasta tener necesidad real.
- Backend contract:
  - `GET /api/user/profile` debe incluir `role` o `roles`
  - login/register/profile deben ser consistentes con el mismo shape de usuario
- Response sugerida:
```json
{
  "id": "user-id",
  "firstName": "Ada",
  "lastName": "Lovelace",
  "email": "ada@example.com",
  "role": "admin"
}
```
- Acceptance Criteria:
  - usuarios normales reciben `role: "user"`
  - admins reciben `role: "admin"`
  - JWT/session backend no permite elevar privilegios desde cliente
  - FE puede ocultar rutas/admin nav segun rol, pero backend sigue autorizando server-side

### BE-802 - Admin transcription access endpoints
- Priority: `P1`
- Status: `Ready after BE-801`
- Why:
  - un admin no debe usar `GET /api/transcription/{userId}/jobs` de otro usuario sin reglas claras; conviene contrato admin explicito.
- Endpoints sugeridos:
  - `GET /api/admin/transcription/jobs?page=&pageSize=&search=&status=&userId=`
  - `GET /api/admin/transcription/jobs/{jobId}`
  - opcional: `GET /api/admin/users?search=` para filtrar por usuario
- Data needed by FE:
  - jobs con `userId`, `userEmail` o `userName`
  - paginacion real para no cargar todos los jobs
  - filtros por usuario/status/busqueda/fecha si backend puede
- Authorization:
  - solo `role=admin`
  - usuarios normales reciben `403`
  - todas las acciones quedan auditables si se agregan acciones admin mutables
- Scope decision:
  - fase 1 recomendada: read-only admin para ver/listar/reproducir/transcripts de todos los usuarios
  - evitar delete/edit/cancel cross-user hasta que haya una razon de soporte clara
- Acceptance Criteria:
  - admin puede listar jobs de todos los usuarios con filtros basicos
  - admin puede abrir detalle de cualquier job
  - admin puede obtener media URL de cualquier job via endpoint admin o `BE-107` con autorizacion admin
  - usuario normal no puede acceder a jobs ajenos

---

## EPIC G: User/Profile/Settings Backend

### BE-601 - User settings sync

**Alcance acordado por frontend · 2 de diciembre de 2026.** Sincronizar por cuenta el idioma de transcripción, el modelo y la activación del autoguardado. Resumen y traducción se deciden por archivo. El detalle abre en lectura y el intervalo de autoguardado es de 1,5 segundos. Las preferencias del micrófono quedan para su integración real.

- **GET `/api/user/settings`.** Devuelve `200` con `{ "data": { "configured": false, "batchDefaults": { "language": "es", "operatingPoint": "standard" }, "editorDefaults": { "autosaveEnabled": true } } }` como ejemplo para una cuenta sin preferencias guardadas. `configured` indica si la cuenta ya guardó sus preferencias, incluso si eligió los valores iniciales.
- **PATCH `/api/user/settings`.** Acepta cambios parciales, por ejemplo `{ "editorDefaults": { "autosaveEnabled": false } }`, y devuelve las preferencias efectivas en el mismo formato del GET con `configured: true`. Valida los códigos de idioma admitidos para batch, los modelos disponibles en el formulario (`standard`, `enhanced`) y el booleano de autoguardado. Responde `400` ante valores o campos inválidos. Conserva los campos omitidos, incluidos los del mismo bloque.
- **Autenticación y persistencia.** Ambas rutas obtienen la identidad de la sesión y responden `401` sin sesión válida. Guardar por cuenta con actualizaciones parciales atómicas. Confirmar la forma del contrato con César antes de activar la integración.
- **Preferencias locales existentes.** Ofrecer importar solo estos tres campos con confirmación explícita y únicamente si la cuenta aún no guardó preferencias. Si ya tiene preferencias, usar las del servidor. Los cambios por archivo no actualizan la cuenta.
- **Aceptación.** Guardar en escritorio y comprobar idioma, modelo y autoguardado en móvil con la misma cuenta. Verificar que un PATCH de un solo campo conserve los demás y que dos cuentas en el mismo navegador mantengan valores independientes.

### BE-602 - Editable profile

**Frontend implementado · 2 de diciembre de 2026.** Mi perfil consulta `GET /api/user/profile` y envía solo `firstName` y `lastName` al PUT autenticado. Falta validar el guardado con una cuenta de prueba en el despliegue.

- El PUT acepta cambios parciales de nombre, apellido y correo. Un correo ya utilizado por otra cuenta devuelve `400`.
- Tanto GET como PUT devuelven `id`, `firstName`, `lastName` y `email`. La validación también admite `phoneNumber`, pero la respuesta omite ese dato: queda fuera del formulario propuesto.
- Configuración sigue usando preferencias locales. No se encontró una ruta montada de `/api/user/settings`; BE-601 está planificado para incorporar la sincronización por cuenta.

### BE-603 · Cambio de correo de la cuenta

**Para revisión de César.** Restringir el PUT general de perfil para que rechace un correo distinto del actual. Conservar compatibilidad si un cliente reenvía el mismo correo. Probar que nombre y apellido siguen siendo editables.

El cambio de correo queda como flujo separado de frontend y backend. Pedir una nueva comprobación de identidad, verificar el cambio mediante los buzones y mantener la dirección actual para inicio de sesión y recuperación hasta completar las confirmaciones. [Guía de OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#changing-a-users-registered-email-address)

---

## EPIC H: API Consistency And Error Contract

### BE-701 - Unified error envelope
- Priority: `P1`
- Status: `Ready`
- HTTP guidance:
  - `400` validation
  - `401/403` auth
  - `404` not found
  - `409` invalid business state
  - `413` file too large
  - `415` unsupported media type
  - `429` limits
  - `5xx` internal/provider
- Error body sugerido:
```json
{
  "message": "Error legible para UI",
  "code": "BUSINESS_RULE_OR_PROVIDER_ERROR",
  "details": {}
}
```

---

## Suggested Sprint Cut

### Delivered Backend 1 (batch jobs must-have)
- BE-105, BE-106, BE-201, BE-202, BE-203

### Delivered Backend 2 (editable transcript)
- BE-301, BE-302

### Sprint Backend 1.5 (media playback and limits)
- BE-107, BE-108 decision

### Sprint Backend 2 (job events)
- BE-401, BE-403

### Sprint Backend 3 (Speechmatics completion flow)
- BE-404, BE-401 validation follow-up if needed, BE-403 hardening

### Sprint Backend 4 (roles/admin if approved)
- BE-801, BE-802

### Sprint Backend 5 (realtime dashboard)
- BE-501, BE-504, BE-503 (+ BE-502 opcional)

---

## Definition of Done global
- Endpoint implementado + tests backend.
- Documentado en OpenAPI/Swagger.
- Manejo de errores consistente.
- Validacion de ownership/autorizacion en todos los endpoints.
- Compatibilidad verificada con frontend actual.
