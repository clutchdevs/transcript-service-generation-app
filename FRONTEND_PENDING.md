# Frontend Pending Board

Este board refleja el estado actual del frontend. Separar siempre estos dos conceptos:

- **Job realtime events**: notificaciones de lifecycle de jobs batch via Centrifugo (`/api/realtime/token`, canal `user#<userId>`).
- **Speechmatics Realtime**: transcripción por micrófono desde `/dashboard/realtime`. La pantalla todavía simula la sesión. El relay propuesto por frontend y la conexión directa con JWT temporal propuesta por backend siguen pendientes de acuerdo con César.

## Contexto actual · 2026-11-26

- Angular `21.2.x`, standalone components, signals y Jest.
- FE ya soporta crear jobs de audio/video, listar jobs, detalle directo por job, transcript original, editor tokenizado persistente sobre `Speechmatics results[]`, toasts, modales, summary/translations/errors, settings locales, delete, update title y cancel en detalle.
- Backend ya entrego soporte batch clave: audio/video upload, transcript enriquecido persistido, summarization/translation passthrough, migracion `model`, y persistencia de transcript editado estructurado.
- Decision de producto/editor: abandonar editor libre de texto plano. El editor actual opera sobre `Speechmatics results[]` por token/palabra para preservar timestamps, confidence, speaker, language y puntuacion.
- Reproduccion de audio/video en listado/detalle e highlight por palabra en detalle ya tienen contrato backend: `GET /api/transcription/jobs/{jobId}/media-url`.
- Roles/admin no existen aun en contrato frontend. Admin aporta valor si se necesita soporte operativo/auditoria multiusuario; no es imprescindible para un MVP self-service simple.
- Centrifugo esta implementado en frontend para eventos de jobs, pero el handshake público devolvió `101` desde ambos dominios de producción y `403` desde `http://localhost:4200`. Falta validar la publicación autenticada.
- El polling fallback sigue siendo necesario para jobs pendientes incluso cuando Centrifugo exista, porque debe funcionar como safety net.
- `/dashboard/realtime` simula la sesión. La captura del micrófono, la conexión WebSocket y el procesamiento de resultados reales siguen pendientes.

## Roadmap split

### Criterios de cierre acordados · revisión del 2 de diciembre de 2026

| Tarea | Estado y criterio de cierre |
|---|---|
| **Guardado del editor** | Implementado. Las pruebas cubren una edición nueva durante una respuesta lenta y dos autoguardados consecutivos. Cada confirmación corresponde al texto enviado. También se probó en Chrome el fallo y reintento desde Traducciones con una API simulada. Queda comprobar el reintento con teclado abierto en un teléfono real. |
| **Preferencias del editor** | Implementados el autoguardado, la demora y el modo inicial. Con autoguardado desactivado el cambio queda pendiente hasta guardar manualmente. Insertar, guardar y reabrir se comprobó con una API simulada. La sincronización entre dispositivos corresponde a BE-601. |
| **Reproducción y lectura** | El listado usa un reproductor compartido. El detalle tiene reproductor arriba y barra compacta, resaltado por palabra, marcas de tiempo por párrafo y acciones de edición junto al párrafo seleccionado. Probar audio y video reales en escritorio y móvil, estabilidad de filas, duración, fin y repetición, archivo inaccesible, inserción con teclado abierto y regreso desde Traducciones. En lectura, el salto actual se hace desde la marca del párrafo. Queda por implementar y validar el salto directo al seleccionar una palabra. |
| **Seguimiento de trabajos** | FE-JB-002 está integrado, con verificación autenticada pendiente. Observar con César una publicación real en el canal del usuario, comprobar por separado el polling y verificar que la misma transición genere un solo aviso. |
| **Extensión de la interfaz** | El menú de cuenta, la edición de nombre y apellido y la revisión de Nueva transcripción están implementados. Quedan las pruebas autenticadas de Mi perfil y de carga con archivos reales, más la revisión de Configuración con teclado y en móvil. |
| **Micrófono** | Acordar el contrato y el destino del WebSocket antes de integrar. La prueba de cierre requiere una sesión real que inicie, muestre parciales y finales, detenga la captura y conserve lo ya recibido si se desconecta. |

### Orden de trabajo acordado · 27 de noviembre de 2026

1. **Duración de archivos (FE-MD-002).** Presentación resuelta en frontend. Validar con un MP4 histórico de producción y seguir BE-109 con César.
2. **Prueba móvil con archivos reales (FE-MD-001).** Se probó la reproducción en el listado. En detalle se confirmó el resaltado, el avance y el retroceso desde la barra, y la duración del video al cargar. Tras mover el reproductor arriba y revisar el editor, falta validar la repetición al llegar al final y la lectura con el resaltado animado, agregar y cancelar una palabra con el teclado abierto, guardar y reabrir. También queda probar un trabajo cuyo original ya no esté disponible.
3. **Eventos de trabajos (FE-JB-002).** Validar con César una publicación en el canal autenticado. Puede avanzar en paralelo con la prueba móvil.
4. **Mi perfil, Nueva transcripción y Configuración.** Verificar Mi perfil y el envío de audio y video con una cuenta de prueba. Revisar Configuración y comprobar que los valores guardados sigan aplicándose al crear transcripciones.
5. **Editor (FE-ED-003).** Usar la prueba móvil para decidir si hay que acercar las acciones a la palabra en párrafos largos. La inserción antes y después ya está disponible. La consulta de confianza queda como mejora posterior.
6. **Micrófono (FE-RT-004).** Acordar con César el contrato de sesión antes de integrar captura, resultados parciales y finales, cierre y recuperación.
7. **Separación de hablantes en archivos (FE-NT-005 y BE-204).** Dejar para el final, después de los demás pendientes del roadmap.

### Cuenta · revisión del frontend del 27 de noviembre de 2026

| Orden | Pendiente | Comprobación para cerrarlo |
|---|---|---|
| 1 | **Menú de cuenta · implementado el 2 de diciembre de 2026.** Se separaron avatar, identidad y flecha. El botón expone el estado del menú y hay tres acciones enfocables. | Chrome a 320, 390, 1280 y 1440 px con nombre y correo largos. Verificados apertura, foco inicial, flechas, Escape y navegación a Mi perfil y Configuración. |
| 2 | **Mi perfil · implementado el 2 de diciembre de 2026.** Consulta el perfil y permite editar nombre y apellido mediante `GET` y `PUT /api/user/profile`. El correo se muestra como dato de consulta. | En Chrome y con API simulada se verificó a cuatro anchos que cancelar descarta el borrador, un error conserva lo escrito, el guardado actualiza el menú y los cambios persisten al reabrir. Queda la prueba autenticada en el entorno desplegado. |
| 3 | **Configuración.** Agrupar preferencias de archivos y editor, aclarar que se guardan en este navegador y señalar que el micrófono está en preparación. Reutilizar FE-UI-001/002 y FE-QA-001. | Asociar etiquetas y controles, sustituir «Debounce autosave» por una descripción legible y distinguir guardar de restablecer. Verificar con teclado y en móvil que las preferencias guardadas se aplican al crear un trabajo y al reabrir el editor. |

**Cambio de correo (BE-603).** Queda como flujo separado. El formulario de perfil envía solo `firstName` y `lastName`. César debe restringir el cambio directo de correo en el endpoint general de perfil.

**Configuración por cuenta (BE-601) · planificada el 27 de noviembre de 2026.** La mejora visual puede empezar ahora. Antes de cerrar el rediseño, integrar la lectura y el guardado de preferencias de archivos y editor para el usuario autenticado. Si ya hay ajustes guardados en el servidor, usarlos. Ofrecer importar los ajustes locales antiguos solo cuando la cuenta aún no tenga configuración propia, con confirmación explícita. Validar la sincronización escritorio–móvil y el aislamiento entre dos cuentas en el mismo navegador. [Contrato propuesto para revisión de César](https://github.com/cedaesca/transcriptor/blob/44e63fe/docs/BACKEND_PENDING.md#be-601---user-settings-sync)

### Se puede hacer sin backend
- `FE-MD-001`: probar en un teléfono físico la reproducción de audio y video, el paso del listado al detalle y el teclado durante la corrección.
- `FE-RT-003`: completar panel/config local del mock de Speechmatics Realtime segun config permitida por docs/backend.
- `FE-NT-002`: revisar edge cases restantes de payload invalido y errores de provider.
- `FE-NT-003`: presets locales.
- `FE-UI-001`: unificar tipos de opciones/selects.
- `FE-UI-002`: migrar Settings a primitives UI.
- `FE-UI-003`: documentar primitives UI internas.
- `FE-QA-001`, `FE-QA-002`, `FE-QA-003`: ampliar tests frontend con mocks.
- `FE-QA-004`: pipeline local `npm test` y `npm run build`.

### Necesita backend o infra si o si
- `FE-JB-002`: validar la recepción por WebSocket con un trabajo de prueba y una sesión autenticada.
- `FE-AD-001` y `FE-AD-002`: admin/roles dependen de `BE-801` y `BE-802` si producto aprueba esa capacidad.
- `FE-ST-005`: indicadores reales dependen de contratos/capabilities backend o acuerdo manual de estado.
- `FE-RT-004`: acordar la arquitectura y verificar el contrato con backend antes de integrar Speechmatics Realtime (`BE-501/503/504`).

### Local ahora, backend eventualmente
- Preferencias de usuario (`batchDefaults`, `editorDefaults`, `realtimeDefaults`) viven en localStorage por ahora.
- El detalle guarda el transcript editado en backend como `{ editedTranscript: { results: [] } }`. Las preferencias del editor se leen desde localStorage.
- Presets pueden empezar locales y migrar a backend si se requiere multi-device.

---

## EPIC A: Job Lifecycle UI And Events

### FE-JB-001 - Job service contract expansion
- Priority: `P0`
- Estimate: `M`
- Status: `Done`
- Implementado:
  - `getJobById(jobId)`
  - `deleteJob(jobId)`
  - `updateJobTitle(jobId, title)`
  - `cancelJob(jobId)`
  - create-job sin `userId` en body
  - `statusId = 5` como `Cancelado`
  - normalizacion de `fileSize`, `isDeleted` y `deletedAt`
- Sigue fuera de este ticket:
  - flujo futuro de crear un job nuevo desde un fallo, si producto lo necesita
- Relacionado ya implementado en `FE-ED-002`:
  - `saveEditedTranscript(jobId, payload)`
  - hidratacion de `editedTranscript` desde `GET /api/transcription/jobs/:jobId`

### FE-JB-002 - Centrifugo event store for job updates
- Priority: `P0`
- Estimate: `M`
- Status: `Done`
- Implementado:
  - conexion Centrifugo con `POST /api/realtime/token`
  - WebSocket `wss://realtime.transcriptor.space/connection/websocket`
  - canal `user#<userId>`
  - normalizacion de eventos `transcription.completed`, `transcription.failed`, `job.updated`, `job.deleted`, `job.canceled`
  - actualizacion de lista/detalle ante eventos
  - fallback polling si realtime falla o no esta disponible
  - safety-net polling para jobs pendientes aunque Centrifugo conecte
  - deteccion polling de `PENDING -> COMPLETED/FAILED/CANCELED`
- Verificación pendiente: suscribir `user#<userId>` y observar una publicación del mismo trabajo. Probar por separado el polling y que la misma transición genere un solo aviso. En la prueba anterior, el origen local `http://localhost:4200` obtuvo `403`.

### FE-JB-003 - Switch job actions from placeholders to API hooks
- Priority: `P1`
- Estimate: `M`
- Status: `Done`
- Backend dependency: `No for implemented actions`
- Implementado:
  - detalle usa `GET /api/transcription/jobs/:jobId`
  - detalle actualiza titulo con `PATCH /api/transcription/jobs/:jobId`
  - detalle elimina con `DELETE /api/transcription/jobs/:jobId`
  - detalle cancela con `POST /api/transcription/jobs/:jobId/cancel`
  - listado elimina con `DELETE /api/transcription/jobs/:jobId`
- Fuera de scope actual:
  - retry de jobs fallidos. Backend no lo prioriza porque no hay contrato claro con Speechmatics.
  - cancelacion desde tabla. Hoy la accion vive en detalle; si vuelve a la tabla, reutilizar `cancelJob(jobId)`.
- Pendiente relacionado:
  - si producto quiere cancelar desde tabla, reutilizar `cancelJob(jobId)` ya disponible en service

## EPIC B: Settings As Control Center

### FE-ST-001 - Build Settings structure
- Priority: `P0`
- Estimate: `S`
- Status: `Done`
- Implementado:
  - pantalla `/dashboard/settings`
  - estructura por secciones
  - acciones guardar/reset con toasts

### FE-ST-002 - Batch defaults settings
- Priority: `P0`
- Estimate: `M`
- Status: `Done`
- Implementado:
  - idioma por defecto
  - operating point por defecto
  - resumen default
  - traduccion default con maximo 5 targets
  - normalizacion de traduccion segun regla Speechmatics: desde ingles a targets soportados, o desde idioma no-ingles soportado solo hacia `en`
  - persistencia en localStorage
  - `new-transcription` lee defaults al abrir y al limpiar

### FE-ST-003 - Editor defaults settings
- Priority: `P1`
- Estimate: `S`
- Status: `Done`
- Backend dependency: `No`
- Implementado:
  - UI en Settings
  - persistencia local de `autosaveEnabled`, `autosaveDebounceMs`, `startInEditableMode`
  - el detalle aplica el modo inicial, la activación y la demora del autoguardado
  - cada confirmación corresponde a los resultados enviados; las ediciones posteriores quedan pendientes
  - el modo manual indica «Cambios sin guardar» hasta confirmar el guardado

### FE-ST-004 - Speechmatics Realtime defaults in Settings
- Priority: `P1`
- Estimate: `S`
- Status: `Done for local settings`
- Implementado:
  - region preferida
  - max delay default
  - parciales default
  - diarizacion default
- Pendiente:
  - `/dashboard/realtime` debe consumir estos defaults cuando se conecte a Speechmatics Realtime real

### FE-ST-005 - Backend capability indicators
- Priority: `P2`
- Estimate: `S`
- Status: `Ready`
- Scope:
  - mostrar estado de integracion backend por feature:
    - single job
    - delete
    - cancel
    - edited transcript persist
    - Centrifugo job events
    - Speechmatics realtime token

---

## EPIC C: Speechmatics Realtime Dashboard

### FE-RT-001 - Add route and sidenav item for Realtime
- Priority: `P0`
- Estimate: `S`
- Status: `Done`
- Implementado:
  - ruta `/dashboard/realtime`
  - item `Realtime` en sidenav
  - componente standalone `Realtime`
- Nota:
  - el estado activo lo maneja `routerLinkActive` en `app-sidenav-item`

### FE-RT-002 - Realtime page UI scaffold with simulated connection states
- Priority: `P0`
- Estimate: `M`
- Status: `Done as mock UI`
- Implementado:
  - estados `disconnected`, `connecting`, `live`, `reconnecting`, `error`
  - acciones `Iniciar`, `Detener`, `Reintentar`, `Simular error`
  - panel parcial/final simulado
- Nota:
  - esto no usa Centrifugo; es UI mock para Speechmatics Realtime.
  - actualmente `src/app/features/dashboard/pages/realtime/realtime.ts` solo simula estados con `setTimeout`.
  - no hay captura de microfono (`getUserMedia`/`AudioContext`), WebSocket Speechmatics ni SDK instalado.

### FE-RT-003 - Realtime config panel
- Priority: `P1`
- Estimate: `M`
- Status: `Partial`
- Backend dependency: `BE-501 sin verificar`
- Code TODOs:
  - `src/app/features/dashboard/pages/realtime/realtime.ts`
- Implementado:
  - idioma
  - `maxDelay`
  - parciales ON/OFF
  - diarizacion (`none/speaker/channel`)
- Pendiente:
  - traer `GET /api/transcription/realtime/config` una vez y construir selectores desde `data`
  - alinear opciones con política devuelta por config cuando esté disponible
  - validar `maxDelay` segun docs: `0.7-4`
  - agregar `maxDelayMode`: `flexible`/`fixed` si producto lo quiere exponer
  - decidir si mostrar `model`: `standard`/`enhanced`; no exponer `melia-1` en MVP Realtime normal
  - decidir si `channel_and_speaker` se expone; hoy solo hay `none/speaker/channel`
  - no mostrar `auto`, `melia-1`, `channel_and_speaker` ni translation mientras config indique `translationSupported: false`
  - validaciones completas de combinaciones invalidas segun Speechmatics
  - consumir defaults de Settings

### FE-RT-004 - Speechmatics Realtime adapter
- Priority: `P0`
- Estimate: `L`
- Status: `Pendiente de verificar el relay`
- Backend dependency: `BE-501`, `BE-504`, `BE-503`
- Docs:
  - Quickstart: https://docs.speechmatics.com/speech-to-text/realtime/quickstart
  - API reference: https://docs.speechmatics.com/api-ref/realtime-transcription-websocket
  - Input: https://docs.speechmatics.com/speech-to-text/realtime/input
  - Output/latency: https://docs.speechmatics.com/speech-to-text/realtime/output
- Code TODOs:
  - `src/app/features/dashboard/pages/realtime/realtime.ts`
- Current state:
  - no SDK Speechmatics instalado (`@speechmatics/real-time-client`, `@speechmatics/browser-audio-input`, `@speechmatics/auth`)
  - no adapter/service dedicado
  - no audio capture
  - no WebSocket real
- Scope pendiente:
  - crear service/adapter Angular para Speechmatics Realtime separado del componente
  - consumir `GET /api/transcription/realtime/config`
  - pedir sesion con `POST /api/transcription/realtime/session` cuando el usuario inicia grabacion
  - conectar con `new WebSocket(data.wsUrl)` a nuestro backend relay, no a Speechmatics
  - guardar `sessionId` para soporte/debug y no loguear `wsUrl`
  - enviar `StartRecognition` con `transcription_config` y `audio_format`
  - usar `transcriptionConfig` devuelto por backend en `/session` sin modificarlo
  - capturar microfono con permiso del usuario
  - enviar audio binario como `AddAudio` despues de recibir `RecognitionStarted`
  - preferir `audio_format.type = "raw"` segun docs, con encoding/sample_rate acordados por el adapter
  - docs permiten raw encodings `pcm_f32le`, `pcm_s16le`, `mulaw`; decidir uno y mantenerlo consistente con la captura del microfono
  - procesar `AddPartialTranscript` y `AddTranscript` reales
  - acumular finales y reemplazar parcial actual hasta que llegue final
  - manejar `RecognitionStarted`, `AudioAdded`, `EndOfTranscript`, `Info`, `Warning`, `Error`
  - manejar start/stop/retry con errores reales
  - enviar `EndOfStream` al detener si se usa WebSocket nativo/protocolo directo
  - proteger contra exceso de buffer (`WebSocket.bufferedAmount`) si se envia audio mas rapido que realtime
  - aplicar guardrails de token/rate limit cuando backend entregue `BE-503`
- Implementation options:
  - Opcion A: instalar SDK oficial `@speechmatics/real-time-client` y capturar audio con `@speechmatics/browser-audio-input` si permite usar `wsUrl` custom del backend relay.
  - Opcion B: WebSocket nativo + `getUserMedia`/`AudioContext`/AudioWorklet para convertir microfono a PCM raw.
  - No usar `@speechmatics/auth` en frontend; ninguna credencial Speechmatics llega al cliente.
- Realtime message mapping:
  - `AddPartialTranscript`: mostrar texto parcial; no confiar en confidence de partials.
  - `AddTranscript`: agregar final a la lista y limpiar parcial relacionado.
  - `Error`: mover UI a `error` y mostrar `type/reason` legible.
  - `Warning`: mostrar warning no bloqueante, especialmente translation/session/idle warnings.
  - `Info.concurrent_session_usage`: opcional mostrar cuota/uso si viene.
- Bloqueado por:
  - identificar la rama o despliegue del relay. En `master` local no aparecen estas rutas y el GET público de configuración sin credenciales devolvió `404`.

### FE-RT-004A - Realtime session API service
- Priority: `P0`
- Estimate: `S`
- Status: `Ready`
- Backend dependency: `BE-501 sin verificar`
- Scope:
  - agregar tipos para realtime config/session
  - `getRealtimeConfig()` -> `GET /api/transcription/realtime/config`
  - `createRealtimeSession(request)` -> `POST /api/transcription/realtime/session`
  - manejar `400`, `401`, `429` y `Retry-After`
  - tests de service

### FE-RT-005 - Browser microphone audio pipeline
- Priority: `P0`
- Estimate: `M`
- Status: `Ready after adapter decision`
- Backend dependency: `BE-501` for real session, but audio capture can be prototyped locally
- Why:
  - Speechmatics Realtime recibe audio por WebSocket; para browser hay que capturar microfono y enviar chunks binarios.
- Scope:
  - pedir permiso con `navigator.mediaDevices.getUserMedia({ audio: true })`
  - mostrar estados de permiso: pendiente, concedido, denegado, no soportado
  - capturar audio raw y convertir/emitir chunks compatibles con `audio_format`
  - definir `sample_rate` real del pipeline y enviarlo en `StartRecognition`
  - limpiar tracks/audio context al detener o destruir componente
  - manejar dispositivos sin microfono o navegadores sin soporte
  - tests unitarios con mocks de `mediaDevices` donde sea viable
- Open decision:
  - usar `@speechmatics/browser-audio-input` o implementar pipeline propio con Web Audio API

### FE-RT-006 - Realtime error/retry UX
- Priority: `P1`
- Estimate: `S`
- Status: `Ready after FE-RT-004`
- Docs behavior:
  - Speechmatics recomienda retry con intervalo `5-10s` para `quota_exceeded` (`4005`), `job_error` (`4013`) e `internal_error` (`1011`).
  - otros errores como `not_authorised`, `invalid_config`, `invalid_language`, `invalid_model` no deben reintentarse automaticamente sin cambiar config/token.
- Comportamiento previsto del relay, pendiente de verificar:
  - `4400`: `StartRecognition` fuera de policy; bug FE
  - `4429`: limite de sesiones concurrentes
  - `4502`: backend no pudo conectar con Speechmatics; retry con backoff
  - `4408`: maximo 2h de sesion
  - `4409`: 5 min sin audio
  - `4413`: audio mas rapido de lo que se puede procesar
  - `1006`: cierre abrupto/deploy; conservar texto final y ofrecer reanudar con session nueva
- Scope:
  - mapear close codes y mensajes `Error` a copy legible
  - retry manual y retry automatico solo para casos recomendados
  - para cualquier reconexion pedir nueva `/realtime/session`, nunca reutilizar `wsUrl`
  - bloquear start mientras hay session activa/conectando
  - registrar ultima razon de cierre para soporte/debug

### FE-RT-007 - Persist realtime session result (optional)
- Priority: `P3`
- Estimate: `M`
- Status: `Backlog / product decision`
- Backend dependency: `BE-502`
- Why:
  - no es necesario si el modulo Realtime solo muestra transcripcion en vivo.
  - si se quiere historial, el FE debe guardar finales acumulados y posiblemente `results[]` al cerrar.
- Scope if approved:
  - construir payload final desde `AddTranscript.results`
  - enviar al backend al detener o al recibir `EndOfTranscript`
  - mostrar sesion realtime guardada en historial si backend la modela como job

---

## EPIC D: New Transcription UX Hardening

### FE-NT-001 - Use Settings defaults in create-job form
- Priority: `P0`
- Estimate: `S`
- Status: `Done`
- Implementado:
  - hidrata formulario con defaults guardados
  - permite override por job
  - limpia volviendo a defaults guardados

### FE-NT-005 · Separar hablantes en archivos

**Postergado al final del roadmap · 1 de diciembre de 2026.** El equipo de frontend verificó que Nueva transcripción aún no envía `transcription_config.diarization`. El selector de Tiempo real corresponde a otro flujo.

- Agregar **Separar hablantes** en Nueva transcripción, desactivado por defecto. Al activarlo, enviar `transcription_config.diarization: "speaker"` en el campo multipart `config` de `POST /api/transcription/create-job`. El backend revisado ya reenvía el campo. Su tipado, validación y prueba integral se siguen en [BE-204](BACKEND_PENDING.md#be-204--diarización-de-hablantes-en-batch).
- Mostrar `S1`, `S2` y siguientes como **Hablante 1**, **Hablante 2**, etc. En resultados con voces distinguidas, mostrar `UU` como **Hablante sin identificar**. Si solo hay valores desconocidos o ausentes, dejar las marcas de tiempo sin etiqueta. Conservar `speaker` y los tiempos originales en el JSON.
- Probar un audio nuevo con dos voces y la opción activa, uno sin activarla y un trabajo histórico con `UU`. Comprobar que el detalle y el editor conservan las etiquetas al guardar. Los históricos requieren volver a procesar el archivo para obtener una nueva atribución. [Documentación de Speechmatics Batch](https://docs.speechmatics.com/speech-to-text/batch/batch-diarization#speaker-diarization)

### FE-NT-002 - Validation and helper copy improvements
- Priority: `P1`
- Estimate: `S`
- Status: `Partial / mostly done`
- Implementado:
  - aplica la misma validación al selector y al arrastre de archivos (`wav`, `mp3`, `aac`, `ogg`, `mpeg`, `amr`, `m4a`, `mp4`, `flac`, `webm`, `mov`)
  - rechaza archivos vacíos y cargas múltiples y conserva el archivo anterior si la nueva selección es inválida
  - maximo `500 MB`
  - bloquea traduccion sin targets
  - maximo 5 idiomas destino
  - traduccion segun docs Speechmatics: `en -> targets` o `idioma no-ingles soportado -> en`
  - copy dinamico en `new-transcription` y `settings` para explicar la limitacion de traduccion
  - indica el envío en curso, bloquea envíos duplicados simultáneos y conserva el archivo y las opciones al fallar
  - en fallos sin confirmación, permite revisar el listado en otra pestaña antes de reintentar manualmente
- Pendiente:
  - verificar con una cuenta de prueba una carga real de audio, otra de video y el rechazo real del proveedor

### FE-NT-004 - Audio/video upload support
- Priority: `P0`
- Estimate: `S`
- Status: `Done`
- Backend dependency: `BE-105 delivered`
- Implementado:
  - `new-transcription` acepta audio/video manteniendo multipart field `audioFile`
  - acepta extensiones oficiales Speechmatics Batch iniciales: `wav`, `mp3`, `aac`, `ogg`, `mpeg`, `amr`, `m4a`, `mp4`, `flac`
  - copy actualizado a audio/video
  - limite frontend subido a `500 MB` para coincidir con backend actual
  - tests de validacion cubren `mp4`, formato invalido y limite `500 MB`
- Backend delivered:
  - `POST /api/transcription/create-job` acepta audio/video manteniendo el campo multipart `audioFile`
  - limite backend: `500 MB`
  - `GET /api/transcription/jobs/:jobId` agrega metadata de media: `mediaType`, `mimeType`, `extension`
  - formato invalido devuelve `400` con mensaje `Invalid file type. Only audio and video files are allowed.`
- Pendiente externo:
  - si backend sube limite a `< 1 GB` para alinearse con Speechmatics, FE debe actualizar validacion/copy/tests para coincidir
- El selector y la validación de carga ya incluyen WebM y MOV.

### FE-MD-001 - Media playback in list/detail and word highlight
- Priority: `P0`
- Estimate: `M`
- Estado al 27 de noviembre de 2026: listado y detalle implementados. En Chrome se verificó con audio local el paso al detalle en pausa y en reproducción, conservando posición y velocidad. Pendientes: teléfono físico, teclado real y archivos de usuarios.
- Backend dependency: `BE-107 delivered`
- Why:
  - FE solo recibe `filePath?: string`, que no debe asumirse publico ni reproducible.
  - Para `<audio>`/`<video>` se necesita URL segura o endpoint autenticado compatible con navegador.
  - El highlight por palabra ya es viable con `results[].start_time` y `results[].end_time`.
- Backend contract requerido:
  - `GET /api/transcription/jobs/{jobId}/media-url` devuelve `mediaUrl`, `expiresIn: 900`, `mediaType`, `mimeType`
  - `mediaUrl` se usa directo en `src`; no requiere headers y no debe loguearse
  - backend/storage soporta `Range` / `206` para seek
  - `410` significa media no disponible para historico viejo o archivo perdido; ocultar player/no toast rojo
- Alcance para verificar en navegador:
  - pedir media-url en el momento del play, no al renderizar listado/detalle
  - en listado, agregar reproduccion compacta por job completado sin hacer N requests al montar
  - en detalle, renderizar player arriba del transcript
  - usar `<audio controls>` para audio y `<video controls>` para video segun `metadata.mediaType` o `mimeType`
  - manejar `error` del media element: pedir URL nueva y reintentar una vez antes de mostrar error
  - escuchar `timeupdate` y calcular token activo por timestamp
  - resaltar token activo en modo original/editado
  - implementar y validar el salto al instante exacto al seleccionar una palabra en lectura
  - tokens soft-deleted no se resaltan salvo que esten visibles
  - renovar URL si expiro o si la pestaña estuvo abierta mas de 15 min
  - tests de render en listado/detalle, seek y calculo de token activo

### FE-MD-002 · Duración desconocida en listado y detalle

**Implementado en frontend · 27 de noviembre de 2026.** El listado y el detalle muestran «Duración no disponible» para medidas ausentes o inválidas. Al abrir un archivo se conserva en memoria su duración positiva y finita para ambas vistas. Al recargar la aplicación se vuelve a partir del dato de la API. Sigue pendiente validar con archivos reales de producción y resolver la persistencia en BE-109.

- Mostrar «Duración no disponible» para un valor ausente, cero o inválido, en el listado y en los datos del detalle. Conservar las duraciones válidas informadas por la API.
- Cuando el reproductor obtenga una duración positiva y finita, usarla para ese trabajo. Abrir el listado debe seguir sin solicitar los archivos de todas las filas.
- Probar un MP4 histórico con cero, un MP4 nuevo con duración conocida, un audio válido y un archivo inaccesible. Coordinar con César el cálculo persistente y la recuperación de datos históricos. [BE-109 en la rama de revisión del backend](https://github.com/cedaesca/transcriptor/blob/b4a33e0/docs/BACKEND_PENDING.md#be-109--duración-de-videos-mp4)

### FE-NT-003 - Presets system

- Priority: `P2`
- Estimate: `M`
- Status: `Backlog`
- Scope:
  - presets locales (Reunion, Podcast, Soporte)
  - aplicar preset al formulario en un clic

---

## EPIC E: Edited Transcript Persistence

### FE-ED-001 - Local free-text editable transcript
- Priority: `P0`
- Estimate: `M`
- Status: `Replaced`
- Implementado:
  - modo original/editable
  - autosave localStorage
  - save status
  - restaurar desde original
- Decision:
  - este editor libre no debe ser la solucion final porque convierte `Speechmatics results[]` a string y pierde estructura por palabra.
  - fue reemplazado por `FE-ED-003`.
  - queda pendiente limpiar el servicio localStorage viejo o convertirlo a fallback estructurado.

### FE-ED-002 - Backend editable transcript persistence
- Priority: `P0`
- Estimate: `M`
- Status: `Done`
- Backend dependency: `BE-301 delivered`, `BE-302 delivered`
- Implementado:
  - `TranscriptionJob.editedTranscript?: EditedTranscriptPayload | null`
  - tipos `EditedTranscriptPayload`, `SaveEditedTranscriptRequest`, `SaveEditedTranscriptResponse`
  - `Transcriptions.saveEditedTranscript(jobId, payload)` usa `PUT /api/transcription/jobs/{jobId}/edited-transcript`
  - detalle hidrata editable desde `job.editedTranscript.results` si existe
  - si no existe, clona `metadata.results` como base editable
  - autosave y guardado manual persisten backend como `{ editedTranscript: { results } }`
- Backend contract:
```json
{
  "editedTranscript": {
    "results": []
  }
}
```
- Decision:
  - no usar wrapper versionado por ahora.
  - no implementar historial de cambios ahora.
  - no resolver conflictos avanzados de dos pestanas/dispositivos ahora.
  - lo importante es no guardar texto plano: el payload debe preservar estructura Speechmatics `results[]`.
- Pendiente relacionado:
  - el detalle ya prescinde de `TranscriptionDraftService`

### FE-ED-003 - Token-based Speechmatics transcript editor
- Priority: `P0`
- Estimate: `L`
- Status: `Done / polish pending`
- Backend dependency: `BE-301 delivered`, `BE-302 delivered`
- Why:
  - Speechmatics JSON conserva `results[]` con `word`, `punctuation`, timestamps, confidence, language y speaker.
  - el editor libre actual pierde esa estructura y no sirve para click-to-seek, revision por confianza o audio/video sincronizado.
- Implementado:
  - utilidades puras en `src/app/core/integrations/speechmatics/transcript-editor.ts`
  - tests unitarios en `transcript-editor.spec.ts`
  - reemplazo de textarea por UI tokenizada inline en detalle
  - render desde `TranscriptResult[]`
  - edicion inline de `alternatives[0].content`
  - inserción de palabras antes o después, incluida la primera, con confirmación antes de sumarlas al texto
  - soft-delete y restauracion de tokens
  - visualización y restauración de palabras eliminadas
  - composicion de texto para copy/download desde tokens
  - guardado backend como `{ editedTranscript: { results: [...] } }`
- Out of scope:
  - historial de versiones
  - colaboracion multiusuario
  - reordenar palabras por drag/drop
  - editar timestamps manualmente
  - soporte `melia-1` en el selector normal
- Pendiente:
  - validar foco, espacio para la frase y acceso a sus acciones con el teclado de un teléfono real
  - evaluar una presentación más clara de idioma y confianza por palabra
  - validar el resaltado ya integrado en `FE-MD-001`

---

## EPIC F: Admin And Roles

### FE-AD-001 - Consume user role in auth/profile
- Priority: `P1`
- Estimate: `S`
- Status: `Blocked by backend / product decision`
- Backend dependency: `BE-801`
- Product value:
  - aporta valor si el equipo necesita soporte operativo, auditoria, debugging y visibilidad de jobs de todos los usuarios.
  - no es necesario para un MVP self-service donde cada usuario solo ve sus propias transcripciones.
- Recommended scope:
  - roles simples: `user` y `admin`
  - evitar permisos granulares hasta tener casos reales
- Scope FE:
  - extender tipo `User` con `role` o `roles`
  - mostrar/ocultar nav admin segun rol
  - agregar guard frontend para rutas admin por UX
  - no confiar solo en FE: backend debe seguir devolviendo `403` si no es admin

### FE-AD-002 - Admin transcriptions dashboard
- Priority: `P1`
- Estimate: `M`
- Status: `Blocked by backend / product decision`
- Backend dependency: `BE-802`, `BE-107` for media playback
- Scope recommended phase 1:
  - read-only admin dashboard
  - listar transcripciones de todos los usuarios con filtros basicos
  - mostrar usuario propietario (`userEmail`/`userName`) en tabla
  - abrir detalle admin de cualquier job
  - reproducir audio/video si `BE-107` autoriza admin
  - no permitir delete/edit/cancel cross-user hasta que haya razon operativa clara
- Backend contract needed:
  - `GET /api/admin/transcription/jobs?page=&pageSize=&search=&status=&userId=`
  - `GET /api/admin/transcription/jobs/{jobId}`
  - opcional `GET /api/admin/users?search=` para filtros
- Risks:
  - requiere paginacion real para no cargar jobs de todos los usuarios en memoria
  - requiere autorizacion backend fuerte, no solo ocultar UI

---

## EPIC G: Internal UI Primitives

### FE-UI-001 - Unify SelectOption types
- Priority: `P1`
- Estimate: `S`
- Status: `Ready`
- Backend dependency: `No`
- Code TODOs:
  - `src/app/features/dashboard/pages/settings/settings.ts`
- Scope:
  - eliminar duplicacion entre `shared/components/ui/select/select.ts` y `core/integrations/speechmatics/constants.ts`
  - elegir un unico tipo para opciones de selects internos
  - actualizar imports sin cambiar comportamiento

### FE-UI-002 - Migrate Settings selects to app-select
- Priority: `P1`
- Estimate: `M`
- Status: `Ready after FE-UI-001`
- Backend dependency: `No`
- Code TODOs:
  - `src/app/features/dashboard/pages/settings/settings.ts`
  - `src/app/features/dashboard/pages/settings/settings.html`
- Scope:
  - reemplazar selects nativos de Settings por `app-select` donde aporte consistencia
  - mantener validaciones actuales de target languages
  - cubrir save/reset con tests

### FE-UI-003 - Document UI primitives pattern
- Priority: `P2`
- Estimate: `S`
- Status: `Ready`
- Backend dependency: `No`
- Scope:
  - documentar que `Modal` es headless/slotted
  - documentar uso recomendado de `app-button`, `app-input`, `app-select`, `app-modal`, `toast`
  - separar primitives UI de layout dashboard (`Header`, `Sidenav`, `UserMenu`)

---

## EPIC H: Testing And Quality

### FE-QA-001 - Expand black-box tests for Settings
- Priority: `P0`
- Estimate: `M`
- Status: `Partial`
- Actual:
  - tests basicos de create/save/reset
- Pendiente:
  - guardar/cargar defaults batch
  - reset defaults completo
  - aplicacion en `new-transcription`
  - editor/realtime defaults

### FE-QA-002 - Realtime page black-box tests
- Priority: `P0`
- Estimate: `M`
- Status: `Partial`
- Actual:
  - create
  - estado error simulado
- Pendiente:
  - start/stop/retry
  - parciales/finales
  - validaciones de config

### FE-QA-003 - Event store and job status update tests
- Priority: `P1`
- Estimate: `M`
- Status: `Partial`
- Actual:
  - tests de token unavailable
  - normalizacion de eventos Epic A
  - polling fallback basico
- Pendiente:
  - eventos simulados actualizan lista/detalle end-to-end
  - edge cases de error/reconexion

### FE-QA-004 - Pipeline verification
- Priority: `P0`
- Estimate: `S`
- Status: `Ready`
- Commands:
  - `npm test`
  - `npm run build`

---

## Suggested Sprint Cut

### Sprint Front 1 (cleanup/polish)
- FE-ST-003, FE-ED-001 cleanup, FE-ED-003 polish, FE-UI-001, FE-UI-003

### Sprint Front 2 (media playback after backend)
- FE-MD-001, FE-QA-003

### Sprint Front 3 (admin if approved)
- FE-AD-001, FE-AD-002

### Sprint Front 4 (UI consistency)
- FE-UI-002, FE-RT-003, FE-QA-002

### Sprint Front 5 (realtime integration)
- FE-RT-004, FE-RT-005, FE-RT-006

---

## Definition of Done
- Feature accesible por ruta/sidenav.
- Estados de carga/error/empty cubiertos.
- Tests relevantes pasando.
- Build de produccion pasando.
- Contratos backend documentados y desacoplados.
