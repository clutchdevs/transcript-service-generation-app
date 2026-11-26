# Transcriptor · Frontend

Dashboard Angular 21.2 para cargar archivos de audio y video, seguir trabajos de transcripción y editar el resultado por palabra. El frontend utiliza componentes standalone, signals, Tailwind CSS y Jest.

## Desarrollo local

Con las dependencias de `package-lock.json`, usar `npm ci` para instalar, `npm start` para abrir el servidor de desarrollo, `npm test` para ejecutar Jest y `npm run build` para compilar. El servidor local escucha por defecto en `http://localhost:4200`. Los entornos Angular de desarrollo y producción apuntan a la API y a Centrifugo remotos.

## Estado al 26 de noviembre de 2026

- **Procesamiento de archivos.** El dashboard permite crear, consultar, renombrar, cancelar y eliminar trabajos. El editor conserva la estructura de Speechmatics y guarda los cambios en la API. Falta aplicar las preferencias del editor y confirmar que una respuesta de guardado lenta solo marque como guardada la versión enviada.
- **Reproducción.** El dashboard incorpora reproducción de audio y video en listado y detalle, sincronización por palabra y soporte de carga WebM y MOV. Quedan pendientes el rediseño de la interfaz y la verificación en navegador.
- **Eventos de trabajos.** Centrifugo entrega avisos al canal de cada usuario y el listado consulta la API cada 15 segundos mientras hay trabajos pendientes. La prueba de apertura del WebSocket devolvió `101` con los dos orígenes web de producción y `403` con `http://localhost:4200`. Falta comprobar la entrega de una publicación real en una sesión autenticada.
- **Micrófono.** La pantalla de transcripción en vivo simula la sesión. En la copia local de `master` del backend no se encontraron las rutas del relay de Speechmatics. La consulta pública sin credenciales a `GET /api/transcription/realtime/config` devolvió `404`.

Las convenciones del repositorio están en [AGENTS.md](AGENTS.md). Los tableros de [frontend](FRONTEND_PENDING.md) y [contratos de backend](BACKEND_PENDING.md) detallan el trabajo pendiente.
