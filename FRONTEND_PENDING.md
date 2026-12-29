# Frontend Pending Board

Este board refleja el estado actual del frontend. Separar siempre estos dos conceptos:

- **Job realtime events**: notificaciones de lifecycle de jobs batch via Centrifugo (`/api/realtime/token`, canal `user#<userId>`).
- **Speechmatics Realtime**: transcripción por micrófono desde `/dashboard/realtime`. La pantalla usa el relay de la API. El entorno debe habilitarlo para iniciar una sesión.

## Contexto actual · 2026-11-26

- Angular `21.2.x`, standalone components, signals y Jest.
- FE ya soporta crear jobs de audio/video, listar jobs, detalle directo por job, transcript original, editor tokenizado persistente sobre `Speechmatics results[]`, toasts, modales, summary/translations/errors, settings locales, delete, update title y cancel en detalle.
- Backend ya entrego soporte batch clave: audio/video upload, transcript enriquecido persistido, summarization/translation passthrough, migracion `model`, y persistencia de transcript editado estructurado.
- Decision de producto/editor: abandonar editor libre de texto plano. El editor actual opera sobre `Speechmatics results[]` por token/palabra para preservar timestamps, confidence, speaker, language y puntuacion.
- Reproduccion de audio/video en listado/detalle e highlight por palabra en detalle ya tienen contrato backend: `GET /api/transcription/jobs/{jobId}/media-url`.
- Roles/admin no existen aun en contrato frontend. Admin aporta valor si se necesita soporte operativo/auditoria multiusuario; no es imprescindible para un MVP self-service simple.
- Centrifugo esta implementado en frontend para eventos de jobs, pero el handshake público devolvió `101` desde ambos dominios de producción y `403` desde `http://localhost:4200`. Falta validar la publicación autenticada.
- El polling fallback sigue siendo necesario para jobs pendientes incluso cuando Centrifugo exista, porque debe funcionar como safety net.
- `/dashboard/realtime` consume el relay. El historial con audio obligatorio de FE-RT-007 y BE-502 está en revisión en `codex/realtime-history`.

## Roadmap split

### Criterios de cierre acordados · revisión del 2 de diciembre de 2026

| Tarea | Estado y criterio de cierre |
|---|---|
| **Guardado del editor** | Implementado. Las pruebas cubren una edición nueva durante una respuesta lenta y dos autoguardados consecutivos. Cada confirmación corresponde al texto enviado. También se probó en Chrome el fallo y reintento desde Traducciones con una API simulada. Queda comprobar el reintento con teclado abierto en un teléfono real. |
| **Preferencias del editor** | Se puede activar o desactivar el autoguardado. El detalle abre en lectura y la demora es de 1,5 segundos. Con autoguardado desactivado, los cambios quedan pendientes hasta guardar manualmente. La sincronización entre dispositivos corresponde a BE-601. |
| **Reproducción y lectura** | El listado usa un reproductor compartido. El detalle tiene reproductor arriba y barra compacta, resaltado por palabra, marcas de tiempo por párrafo y acciones de edición junto al párrafo seleccionado. En lectura se puede escuchar desde la marca del párrafo o desde una palabra con marca de tiempo. Para el cierre queda probar audio y video reales en escritorio y móvil, incluido el salto por palabra, la selección de texto, la duración, la repetición y la edición con el teclado abierto. |
| **Seguimiento de trabajos** | FE-JB-002 está integrado, con verificación autenticada pendiente. Observar con César una publicación real en el canal del usuario, comprobar por separado el polling y verificar que la misma transición genere un solo aviso. |
| **Extensión de la interfaz** | El menú de cuenta, Mi perfil, Nueva transcripción y Configuración están implementados. La pantalla de Configuración se verificó con teclado en Chrome a 320, 390 y 1280 px. Quedan las pruebas autenticadas de Mi perfil y de carga con archivos reales, y la validación de Configuración entre dispositivos (BE-601). |
| **Micrófono** | Captura y texto confirmados en móvil. Se verificó el último fragmento con el relay real y la recuperación tras cortes simulados en Chrome. Queda repetir el corte y la recuperación en un teléfono físico. |

### Orden de trabajo acordado · 27 de noviembre de 2026

1. **Duración de archivos (FE-MD-002).** Presentación resuelta en frontend. Validar con un MP4 histórico de producción y seguir BE-109 con César.
2. **Prueba móvil con archivos reales (FE-MD-001).** Se probó la reproducción en el listado. En detalle se confirmó el resaltado, el avance y el retroceso desde la barra, y la duración del video al cargar. Tras mover el reproductor arriba y revisar el editor, falta validar la repetición al llegar al final y la lectura con el resaltado animado, agregar y cancelar una palabra con el teclado abierto, guardar y reabrir. También queda probar un trabajo cuyo original ya no esté disponible.
3. **Eventos de trabajos (FE-JB-002).** Validar con César una publicación en el canal autenticado. Puede avanzar en paralelo con la prueba móvil.
4. **Mi perfil, Nueva transcripción y Configuración.** Verificar Mi perfil y el envío de audio y video con una cuenta de prueba. Revisar Configuración y comprobar que los valores guardados sigan aplicándose al crear transcripciones.
5. **Editor (FE-ED-003).** Usar la prueba móvil para decidir si hay que acercar las acciones a la palabra en párrafos largos. La inserción antes y después ya está disponible. La consulta de confianza queda como mejora posterior.
6. **Micrófono (FE-RT-004).** Completar la prueba de interrupción y recuperación en un teléfono físico.
7. **Separación de hablantes en archivos (FE-NT-005 y BE-204).** Dejar para el final, después de los demás pendientes del roadmap.

### Cuenta · revisión del frontend del 27 de noviembre de 2026

| Orden | Pendiente | Comprobación para cerrarlo |
|---|---|---|
| 1 | **Menú de cuenta · implementado el 2 de diciembre de 2026.** Se separaron avatar, identidad y flecha. El botón expone el estado del menú y hay tres acciones enfocables. | Chrome a 320, 390, 1280 y 1440 px con nombre y correo largos. Verificados apertura, foco inicial, flechas, Escape y navegación a Mi perfil y Configuración. |
| 2 | **Mi perfil · implementado el 2 de diciembre de 2026.** Consulta el perfil y permite editar nombre y apellido mediante `GET` y `PUT /api/user/profile`. El correo se muestra como dato de consulta. | En Chrome y con API simulada se verificó a cuatro anchos que cancelar descarta el borrador, un error conserva lo escrito, el guardado actualiza el menú y los cambios persisten al reabrir. Queda la prueba autenticada en el entorno desplegado. |
| 3 | **Configuración.** Idioma y modelo predeterminados para Nueva transcripción, y autoguardado para el editor. El guardado usa la cuenta mediante BE-601. | Comprobar que Nueva transcripción y el editor apliquen los valores guardados. Verificar la sincronización entre móvil y escritorio y el aislamiento entre cuentas en el despliegue. |

**Cambio de correo (BE-603).** Queda como flujo separado. El formulario de perfil envía solo `firstName` y `lastName`. César debe restringir el cambio directo de correo en el endpoint general de perfil.

**Configuración por cuenta (BE-601) · integrada el 2 de diciembre de 2026.** El frontend lee y modifica idioma, modelo y autoguardado en la API. Ofrece importar los tres valores locales solo cuando la cuenta todavía no tiene preferencias guardadas. Mientras la API aún no tenga la ruta, conserva el guardado en el navegador y lo indica en Configuración. Si la ruta existe y la consulta falla, Nueva transcripción usa valores iniciales y el editor requiere guardar manualmente. [Contrato](BACKEND_PENDING.md#be-601---user-settings-sync)

### Se puede hacer sin backend
- `FE-MD-001`: probar en un teléfono físico la reproducción de audio y video, el paso del listado al detalle y el teclado durante la corrección.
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
- `FE-RT-004`: completar las pruebas de Speechmatics Realtime en staging (`BE-501/503/504`).

### Local ahora, backend eventualmente
- Idioma, modelo y autoguardado se guardan en la cuenta. localStorage conserva los valores anteriores que el usuario puede importar.
- El detalle guarda el transcript editado en backend como `{ editedTranscript: { results: [] } }`. El autoguardado lee la preferencia de la cuenta.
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
  - el detalle abre en lectura y aplica la activación del autoguardado con una demora de 1,5 segundos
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

### FE-RT-002 a FE-RT-006 · Transcripción por micrófono

**Integrado en frontend · 2 de diciembre de 2026.** La pantalla consulta los idiomas habilitados, pide permiso al iniciar y conecta al relay del backend con una credencial de un solo uso. El navegador envía PCM mono mediante AudioWorklet después de `RecognitionStarted`. La pantalla reemplaza el texto provisional y mantiene el texto confirmado al perder la conexión.

Al detener, se libera el micrófono y se espera el texto final antes de cerrar. Una reconexión manual abre una sesión nueva. Copiar y descargar usan el texto confirmado. Si la configuración responde `503`, la pantalla avisa que el micrófono aún no está habilitado en ese entorno.

**Pruebas en staging.** El 3 de diciembre de 2026 el usuario confirmó captura y transcripción real en móvil. La API autenticada respondió `200` al consultar la configuración y `201` al crear una sesión. En una prueba posterior con voz sintética, el relay envió dos resultados finales tras `EndOfStream`, incluida la última palabra, antes de `EndOfTranscript`. [Contrato de BE-501](BACKEND_PENDING.md#be-501--sesión-y-websocket-para-el-micrófono)

### FE-RT-007 · Historial y editor para sesiones en vivo

**Implementado en la rama de revisión `codex/realtime-history`.** Depende de [BE-502](BACKEND_PENDING.md#be-502--historial-de-sesiones-en-vivo). La interfaz ofrece grabación y guardado cuando la API devuelve `data.history` en la configuración. Pendiente de integrar en ambas ramas principales.

- «Grabar y transcribir» activa el micrófono a petición del usuario. El guardado en el historial siempre incluye audio y palabras confirmadas. El navegador conserva en memoria el mismo PCM enviado al relay y permite escucharlo o descargarlo como WAV. El límite inicial de 40 minutos incluye todos los tramos. Al alcanzarlo se detiene el micrófono y se esperan los resultados finales.
- Al detener, «Seguir grabando» añade al mismo borrador y ajusta los tiempos por las muestras anteriores. «Guardar en Mis transcripciones» cierra el borrador y permite abrir el detalle compartido. «Nueva» ofrece guardar primero, descartar o cancelar. Tras guardar, «Nueva» vuelve a la preparación sin encender el micrófono.
- Se conservan las palabras confirmadas y sus metadatos. Un corte deja una sesión marcada «Interrumpida», sin incluir el texto provisional. El listado distingue las entradas «En vivo» y permite filtrarlas por interrupción. Todas las nuevas entradas admiten reproducción sincronizada. Las entradas antiguas sin audio siguen disponibles para lectura.
- El guardado conserva el mismo identificador al reintentar. Si falla la subida, se mantienen el audio y el texto para volver a intentar o descargar ambos antes de salir. Una recarga puede recuperar el texto y las marcas, pero el audio temporal se pierde. El borrador recuperado se puede copiar, descargar o descartar. Para volver a grabar hay que iniciar una sesión nueva.
- **Comprobado localmente.** Chrome en anchos móviles y de escritorio con micrófono simulado, API y PostgreSQL locales. Se probaron dos tramos seguidos, cierre con última palabra, guardado, reproducción, «Guardar y empezar», edición, reapertura, interrupción, recuperación del texto tras recargar y reintento tras perder la respuesta de guardado. El WAV recuperado de la API local coincidió con el enviado en ambos intentos. Falta repetir en staging con un teléfono físico y almacenamiento remoto.
- **Posterior.** Evaluar resumen y traducción desde el texto guardado, traducción en vivo, vocabulario, preferencias y exportación SRT/VTT. Mantener la diarización al final del plan.

### Vista en vivo y recuperación temporal

- La barra de captura mantiene el tiempo y «Detener» visibles. El texto sigue el dictado mientras se lee al final. Al detener, «Copiar» y «Descargar .txt» esperan el último fragmento.
- En `sessionStorage` se guarda un borrador de texto por cuenta en la pestaña. Incluye los resultados confirmados cuando hay espacio suficiente, el idioma, la duración y el estado de exportación. Se borra al guardar en la cuenta o al descartar. El audio temporal solo existe mientras la vista está abierta.
- Durante la captura, el guardado o con texto o audio pendientes se protege la salida. Con audio, «Detener y revisar» espera el cierre del relay y vuelve al resultado. Si falla la persistencia se conserva el borrador para reintentar.

---

## EPIC D: New Transcription UX Hardening

### FE-NT-001 - Use Settings defaults in create-job form
- Priority: `P0`
- Estimate: `S`
- Status: `Done`
- Implementado:
  - precarga el idioma y el modelo guardados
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
  - texto dinámico en `new-transcription` para explicar los idiomas compatibles con la traducción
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
  - validar al cierre el salto por palabra y la selección de texto con audio y video reales en escritorio y móvil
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
- Jest cubre configuración deshabilitada, cierre tardío, tiempo de espera agotado, reconexión, aislamiento de borradores por cuenta y salida durante la captura.
- En Chrome se probaron anchos de 320, 390, 740 y 1280 px con audio y eventos simulados. Se revisaron textos largos, permisos denegados, cierre al navegar, pérdida de conexión, recuperación tras recarga, descarga y borrado.
- Pendiente de validación en teléfono físico con una interrupción de red durante el dictado y otra al detener.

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
