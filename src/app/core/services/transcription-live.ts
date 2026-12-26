import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { Subject, firstValueFrom, takeUntil, timeout } from 'rxjs';
import { environment } from '../../../environments/environment';
import { Api } from './api/api';

const LIVE_PATH = '/api/transcription/realtime';
const MAX_BUFFERED_BYTES = 128 * 1024;

export type LiveState = 'idle' | 'requesting' | 'connecting' | 'live' | 'finishing' | 'error';
interface LiveConfig {
  languages: string[];
  audio: { encoding: string; channels: number; sampleRates: number[]; maxChunkBytes: number };
}
interface LiveTicket {
  streamPath: string;
  streamToken: string;
}
interface LiveSession {
  end: Subject<void>;
  context?: AudioContext;
  mic?: MediaStream;
  node?: AudioWorkletNode;
  source?: MediaStreamAudioSourceNode;
  socket?: WebSocket;
  deadline?: ReturnType<typeof setTimeout>;
  flushDeadline?: ReturnType<typeof setTimeout>;
  endedStream?: boolean;
}

@Injectable()
export class TranscriptionLive {
  private readonly api = inject(Api);
  private readonly destroyRef = inject(DestroyRef);
  private session: LiveSession | null = null;

  readonly config = signal<LiveConfig | null>(null);
  readonly loadingConfig = signal(false);
  readonly issue = signal('');
  readonly state = signal<LiveState>('idle');
  readonly running = computed(() => this.state() !== 'idle' && this.state() !== 'error');
  readonly partial = signal('');
  readonly final = signal<string[]>([]);

  constructor() {
    this.destroyRef.onDestroy(() => {
      if (this.session) this.release(this.session);
    });
  }

  async load(): Promise<void> {
    if (this.loadingConfig() || this.running()) return;
    this.loadingConfig.set(true);
    this.issue.set('');
    try {
      const { data } = await firstValueFrom(this.api.get<LiveConfig>(LIVE_PATH + '/config').pipe(timeout(7000)));
      if (this.destroyRef.destroyed) return;
      if (!data?.languages?.length || data.audio?.encoding !== 'pcm_s16le' || data.audio.channels !== 1) {
        throw new Error('Unsupported live configuration');
      }
      this.config.set(data);
    } catch (error) {
      if (this.destroyRef.destroyed) return;
      this.config.set(null);
      this.issue.set(this.errorStatus(error) === 503
        ? 'La transcripción por micrófono todavía no está habilitada en este entorno.'
        : 'No pudimos cargar la transcripción en vivo. Puedes volver a intentarlo.');
    } finally {
      if (!this.destroyRef.destroyed) this.loadingConfig.set(false);
    }
  }

  async start(language: string): Promise<void> {
    const config = this.config();
    if (this.running() || !config?.languages.includes(language)) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof AudioContext === 'undefined' || typeof AudioWorkletNode === 'undefined') {
      this.issue.set('Este navegador no permite capturar audio para la transcripción en vivo.');
      this.state.set('error');
      return;
    }

    const session: LiveSession = { end: new Subject<void>() };
    this.session = session;
    this.state.set('requesting');
    this.issue.set('');
    this.partial.set('');

    try {
      const context = new AudioContext();
      session.context = context;
      if (!config.audio.sampleRates.includes(context.sampleRate)) {
        throw new Error('Unsupported sample rate');
      }
      const micRequest = navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 }, video: false })
        .then(mic => {
          if (this.session !== session) {
            mic.getTracks().forEach(track => track.stop());
            return;
          }
          session.mic = mic;
        });
      await micRequest;
      if (this.session !== session || !session.mic) return;
      this.state.set('connecting');
      session.deadline = setTimeout(() => this.fail(session, 'La conexión tardó demasiado. Vuelve a intentarlo.'), 20000);
      await Promise.all([context.resume(), context.audioWorklet.addModule(new URL('live-pcm-processor.js', document.baseURI).href)]);
      if (this.session !== session) return;

      session.node = new AudioWorkletNode(context, 'live-pcm', { channelCount: 1, channelCountMode: 'explicit' });
      session.source = context.createMediaStreamSource(session.mic);
      for (const track of session.mic.getAudioTracks()) {
        track.addEventListener('ended', () => {
          if (this.state() !== 'finishing') this.fail(session, 'Se perdió el acceso al micrófono.');
        }, { once: true });
      }
      const { data } = await firstValueFrom(this.api.post<LiveTicket>(LIVE_PATH + '/session', {
        language, sampleRate: context.sampleRate,
      }).pipe(takeUntil(session.end), timeout(8000)));
      if (this.session !== session) return;
      const socket = new WebSocket(this.streamUrl(data));
      session.socket = socket;
      socket.onmessage = event => this.receive(session, event.data);
      socket.onerror = () => this.fail(session, this.connectionMessage());
      socket.onclose = event => this.fail(session, this.closeMessage(event));
      session.node.port.onmessage = event => this.sendAudio(session, event.data.pcm, event.data.final, config.audio.maxChunkBytes);
      session.node.onprocessorerror = () => this.fail(session, 'Se interrumpió la captura del micrófono.');
    } catch (error) {
      this.fail(session, this.startError(error));
    }
  }

  connectionLost(): void {
    if (this.session) this.fail(this.session, this.connectionMessage());
  }

  clearTranscript(): void {
    if (this.running()) return;
    this.final.set([]);
    this.state.set('idle');
    if (this.config()) this.issue.set('');
  }

  async stop(): Promise<void> {
    const session = this.session;
    if (!session) return;
    if (this.state() === 'finishing') return firstValueFrom(session.end);
    if (this.state() !== 'live') {
      this.release(session);
      this.state.set('idle');
      return;
    }

    const ended = firstValueFrom(session.end);
    this.state.set('finishing');
    session.node?.port.postMessage('flush');
    session.mic?.getTracks().forEach(track => track.stop());
    session.flushDeadline = setTimeout(() => this.endStream(session), 500);
    session.deadline = setTimeout(() => this.fail(session, 'El cierre tardó demasiado. Puede faltar el último fragmento.'), 17000);
    return ended;
  }

  private streamUrl(ticket: LiveTicket | undefined): string {
    if (ticket?.streamPath !== LIVE_PATH + '/stream' || !ticket.streamToken) throw new Error('Invalid streaming ticket');
    const apiUrl = new URL(environment.apiUrl || document.baseURI, document.baseURI);
    const stream = new URL(ticket.streamPath, apiUrl);
    stream.protocol = stream.protocol === 'https:' ? 'wss:' : 'ws:';
    stream.searchParams.set('token', ticket.streamToken);
    return stream.href;
  }

  private receive(session: LiveSession, raw: unknown): void {
    if (this.session !== session || typeof raw !== 'string') return;
    try {
      const payload = JSON.parse(raw) as { message?: string; metadata?: { transcript?: string } };
      switch (payload?.message) {
        case 'RecognitionStarted':
          if (this.state() !== 'connecting') return;
          clearTimeout(session.deadline);
          session.source!.connect(session.node!);
          session.node!.connect(session.context!.destination);
          this.state.set('live');
          break;
        case 'AddPartialTranscript':
          this.partial.set(payload.metadata?.transcript ?? '');
          break;
        case 'AddTranscript': {
          const text = payload.metadata?.transcript?.trim();
          if (text) this.final.update(segments => [...segments, text]);
          this.partial.set('');
          break;
        }
        case 'EndOfTranscript':
          if (this.state() !== 'finishing') return;
          this.release(session);
          this.state.set('idle');
          break;
      }
    } catch {
      this.fail(session, 'Se interrumpió la transcripción en vivo.');
    }
  }

  private sendAudio(session: LiveSession, pcm: ArrayBuffer, final: boolean, maxBytes: number): void {
    if (this.session !== session || session.endedStream || session.socket?.readyState !== WebSocket.OPEN) return;
    if (pcm.byteLength > maxBytes || session.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      this.fail(session, 'La conexión no pudo enviar el audio a tiempo.');
      return;
    }
    try {
      if (pcm.byteLength) session.socket.send(pcm);
      if (final) this.endStream(session);
    } catch {
      this.fail(session, 'Se perdió la conexión mientras enviábamos audio.');
    }
  }

  private endStream(session: LiveSession): void {
    if (this.session !== session || session.endedStream) return;
    session.endedStream = true;
    clearTimeout(session.flushDeadline);
    try {
      if (session.socket?.readyState !== WebSocket.OPEN) throw new Error('Socket unavailable');
      session.socket.send('{"message":"EndOfStream"}');
    } catch {
      this.fail(session, 'Se perdió la conexión antes de finalizar.');
    }
  }

  private fail(session: LiveSession, message: string): void {
    if (this.session !== session) return;
    this.release(session);
    this.issue.set(message);
    this.state.set('error');
  }

  private release(session: LiveSession): void {
    this.session = null;
    session.end.next();
    session.end.complete();
    clearTimeout(session.deadline);
    clearTimeout(session.flushDeadline);
    if (session.socket) {
      session.socket.onmessage = session.socket.onerror = session.socket.onclose = null;
      if (session.socket.readyState < WebSocket.CLOSING) session.socket.close();
    }
    session.mic?.getTracks().forEach(track => track.stop());
    session.source?.disconnect();
    session.node?.disconnect();
    session.node?.port.close();
    if (session.context && session.context.state !== 'closed') void session.context.close().catch(() => undefined);
    this.partial.set('');
  }

  private errorStatus(error: unknown): number | undefined {
    return (error as { status?: number } | null)?.status;
  }

  private startError(error: unknown): string {
    const name = (error as { name?: string } | null)?.name;
    if (name === 'NotAllowedError' || name === 'SecurityError') return 'Permite el acceso al micrófono en el navegador para continuar.';
    if (name === 'NotFoundError' || name === 'NotReadableError') return 'No pudimos usar el micrófono. Comprueba que esté conectado y disponible.';
    if (this.errorStatus(error) === 429) return 'Se alcanzó el límite de sesiones. Cierra otra sesión o inténtalo más tarde.';
    if (this.errorStatus(error) === 503) {
      this.config.set(null);
      return 'La transcripción por micrófono todavía no está habilitada en este entorno.';
    }
    return 'No pudimos iniciar la transcripción. Puedes volver a intentarlo.';
  }

  private connectionMessage(): string {
    if (this.state() === 'connecting' || this.state() === 'requesting') {
      return 'No pudimos conectar. Revisa tu conexión e inténtalo de nuevo.';
    }
    return this.final().length
      ? 'Se perdió la conexión. El texto confirmado sigue disponible. Puede faltar el último fragmento.'
      : 'Se perdió la conexión antes de confirmar el texto. Vuelve a iniciar el micrófono.';
  }

  private closeMessage(event: CloseEvent): string {
    switch (event.code) {
      case 4408: return 'La sesión alcanzó su duración máxima.';
      case 4409: return 'La sesión se cerró después de un periodo sin audio.';
      case 4429: return 'Se alcanzó el límite de sesiones activas.';
      case 1013: return 'El servicio está ocupado. Inténtalo de nuevo en unos segundos.';
      default: return this.connectionMessage();
    }
  }
}
