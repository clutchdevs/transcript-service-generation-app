# Transcriptor · Frontend

Dashboard Angular 21.2 para cargar archivos de audio y video, seguir trabajos de transcripción y editar el resultado por palabra. El frontend utiliza componentes standalone, signals, Tailwind CSS y Jest.

## Desarrollo local

Con las dependencias de `package-lock.json`, usar `npm ci` para instalar, `npm start` para abrir el servidor de desarrollo, `npm test` para ejecutar Jest y `npm run build` para compilar. El servidor local escucha por defecto en `http://localhost:4200`. Los entornos Angular de desarrollo y producción apuntan a la API y a Centrifugo remotos.

## Estado del proyecto

- **Procesamiento de archivos.** El dashboard permite crear, consultar, renombrar, cancelar y eliminar trabajos. El editor conserva la estructura de Speechmatics, aplica las preferencias de edición y autoguardado, y marca como guardada cada versión cuando la API la confirma.
- **Reproducción.** El listado ofrece una vista previa compartida de audio o video. Al abrir el mismo trabajo se conservan el tiempo, la velocidad y la pausa. El detalle ofrece navegación entre Transcripción, Resumen y Traducciones, reproducción desde marcas por párrafo y edición en la frase. En lectura se puede saltar al audio desde una palabra. Queda repetir el flujo completo en un teléfono físico.
- **Eventos de trabajos.** El frontend se suscribe al canal del usuario en Centrifugo y el listado consulta la API cada 15 segundos mientras hay trabajos pendientes. La prueba de apertura del WebSocket devolvió `101` con los dos orígenes web de producción y `403` con `http://localhost:4200`. Falta comprobar la entrega de una publicación real en una sesión autenticada.
- **Micrófono.** Realtime se conecta al relay de la API. En la rama `codex/realtime-history`, «Grabar y transcribir» inicia la captura. Al detenerla, el usuario puede escuchar la grabación y decidir si la guarda en Mis transcripciones. El guardado requiere audio y palabras confirmadas. Está disponible cuando la API anuncia el [contrato de historial](BACKEND_PENDING.md#be-502--historial-de-sesiones-en-vivo).
- **Cuenta.** Mi perfil permite actualizar nombre y apellido y consultar el correo. Configuración guarda las preferencias en la cuenta. Queda validarlas entre dispositivos en el despliegue.

Las convenciones del repositorio están en [AGENTS.md](AGENTS.md). Los tableros de [frontend](FRONTEND_PENDING.md) y [contratos de backend](BACKEND_PENDING.md) detallan el trabajo pendiente.
