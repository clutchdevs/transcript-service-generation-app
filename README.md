# Transcriptor · Frontend

Dashboard Angular 21.2 para cargar archivos de audio y video, seguir trabajos de transcripción y editar el resultado por palabra. El frontend utiliza componentes standalone, signals, Tailwind CSS y Jest.

## Desarrollo local

Con las dependencias de `package-lock.json`, usar `npm ci` para instalar, `npm start` para abrir el servidor de desarrollo, `npm test` para ejecutar Jest y `npm run build` para compilar. El servidor local escucha por defecto en `http://localhost:4200`. Los entornos Angular de desarrollo y producción apuntan a la API y a Centrifugo remotos.

## Estado al 27 de noviembre de 2026

- **Procesamiento de archivos.** El dashboard permite crear, consultar, renombrar, cancelar y eliminar trabajos. El editor conserva la estructura de Speechmatics, aplica las preferencias de edición y autoguardado, y marca como guardada cada versión cuando la API la confirma.
- **Reproducción.** El listado ofrece una vista previa de audio o video. Al abrir el mismo trabajo se conservan el tiempo, la velocidad y la pausa. El detalle agrupa el texto por intervenciones, reproduce desde la marca de tiempo y permite comparar el original con la versión corregida. Queda pendiente probar el flujo en un teléfono físico con archivos de usuario.
- **Eventos de trabajos.** Centrifugo entrega avisos al canal de cada usuario y el listado consulta la API cada 15 segundos mientras hay trabajos pendientes. La prueba de apertura del WebSocket devolvió `101` con los dos orígenes web de producción y `403` con `http://localhost:4200`. Falta comprobar la entrega de una publicación real en una sesión autenticada.
- **Micrófono.** La pantalla de transcripción en vivo simula la sesión. En la copia local de `master` del backend no se encontraron las rutas del relay de Speechmatics. La consulta pública sin credenciales a `GET /api/transcription/realtime/config` devolvió `404`.

Las convenciones del repositorio están en [AGENTS.md](AGENTS.md). Los tableros de [frontend](FRONTEND_PENDING.md) y [contratos de backend](BACKEND_PENDING.md) detallan el trabajo pendiente.
