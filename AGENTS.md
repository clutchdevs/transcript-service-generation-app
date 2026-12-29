# AGENTS.md

## Project Context
This is an Angular transcript dashboard for creating, listing, editing, and monitoring transcription jobs.

## Angular Guidance
For Angular-specific implementation guidance, use the `angular-developer` skill if available.
For creating brand-new Angular applications, use the `angular-new-app` skill if available.

Follow the existing Angular patterns in this repository:
- Standalone components.
- Signals and computed state.
- Services for API and state coordination.
- Shared UI components before adding new UI primitives.

## UI Rules
- In feature templates, prefer `app-button` instead of native `<button>`.
- Preserve the existing dashboard visual language and component structure.

## Realtime And Jobs
- Batch job events use Centrifugo. `/dashboard/realtime` uses the Speechmatics microphone relay on the API host.
- WebSocket URL: `wss://realtime.transcriptor.space/connection/websocket`.
- User channel format: `user#<userId>`.
- Token endpoint: `POST /api/realtime/token`.
- The job list uses safety-net polling for pending jobs, even when Centrifugo connects, because production can connect and subscribe without receiving publications.
- Expected realtime publications include `transcription.completed`, `transcription.failed`, `job.updated`, `job.deleted`, and `job.canceled`.

## Backend Contracts
Current frontend integrations include:
- `POST /api/transcription/create-job`
- `GET /api/transcription/{userId}/jobs`
- `GET /api/transcription/jobs/{jobId}`
- `GET /api/transcription/jobs/{referenceId}/transcript`
- `DELETE /api/transcription/jobs/{jobId}`
- `PATCH /api/transcription/jobs/{jobId}`
- `POST /api/transcription/jobs/{jobId}/cancel`
- `GET /api/transcription/jobs/{jobId}/media-url`
- `GET` and `PATCH /api/user/settings`
- `GET /api/transcription/realtime/config` and `POST /api/transcription/realtime/session`
- Use `POST /api/transcription/realtime/history` only when config advertises `data.history`. Start recording only on explicit “Grabar y transcribir”. Keep the audio in memory until the user saves or leaves. Always include both the WAV and confirmed words when saving. A restored text draft without audio can only be exported or discarded. Keep the draft ID stable across retries.

## Editor
- Load edited results from the job detail and save `{ editedTranscript: { results } }` with `PUT /api/transcription/jobs/{jobId}/edited-transcript`.
- Preserve token timestamps and metadata. Read user preferences from the account API. The old localStorage settings can be imported only after explicit confirmation. The legacy plain-text draft service is outside the active save flow.

## Verification
- Run `npm test` when behavior changes.
- Run `npm run build` after Angular changes.
