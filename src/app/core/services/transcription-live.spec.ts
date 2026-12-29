import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TranscriptionLive } from './transcription-live';
import { Api } from './api/api';
import { LiveRecording } from './live-draft';

describe('TranscriptionLive', () => {
  const replacements: Array<() => void> = [];
  let live: TranscriptionLive;
  let webSocket: FakeSocket;
  let port: { onmessage: ((event: { data: unknown }) => void) | null; postMessage: jest.Mock; close: jest.Mock };
  let getUserMedia: jest.Mock;
  let micStop: jest.Mock;
  let post: jest.Mock;
  let connectSource: jest.Mock;
  let closeContext: jest.Mock;

  class FakeSocket {
    static OPEN = 1;
    static CLOSING = 2;
    readyState = 1;
    bufferedAmount = 0;
    onmessage: ((event: { data: string }) => void) | null = null;
    onclose: ((event: { code: number }) => void) | null = null;
    send = jest.fn();
    close = jest.fn();

    constructor(readonly url: string) {
      webSocket = this;
    }

    receive(payload: object): void {
      this.onmessage?.({ data: JSON.stringify(payload) });
    }
  }

  function replace(target: object, key: string, value: unknown): void {
    const original = Object.getOwnPropertyDescriptor(target, key);
    Object.defineProperty(target, key, { value, configurable: true });
    replacements.push(() => {
      if (original) Object.defineProperty(target, key, original);
      else Reflect.deleteProperty(target, key);
    });
  }

  beforeEach(async () => {
    port = { onmessage: null, postMessage: jest.fn(), close: jest.fn() };
    micStop = jest.fn();
    const track = { stop: micStop, addEventListener: jest.fn() };
    getUserMedia = jest.fn().mockResolvedValue({ getTracks: () => [track], getAudioTracks: () => [track] });
    connectSource = jest.fn();
    closeContext = jest.fn().mockResolvedValue(undefined);
    replace(navigator, 'mediaDevices', { getUserMedia });
    replace(globalThis, 'AudioContext', class {
      constructor(options?: AudioContextOptions) {
        this.sampleRate = options?.sampleRate ?? 48000;
      }
      sampleRate: number;
      audioWorklet = { addModule: jest.fn().mockResolvedValue(undefined) };
      destination = {};
      resume = jest.fn().mockResolvedValue(undefined);
      close = closeContext;
      createMediaStreamSource() { return { connect: connectSource, disconnect: jest.fn() }; }
    });
    replace(globalThis, 'AudioWorkletNode', class {
      port = port;
      connect = jest.fn();
      disconnect = jest.fn();
    });
    replace(globalThis, 'WebSocket', FakeSocket);

    post = jest.fn().mockReturnValue(of({
      success: true, data: { streamPath: '/api/transcription/realtime/stream', streamToken: 'temporary' },
    }));
    const get = jest.fn().mockReturnValue(of({ success: true, data: {
      languages: ['es', 'en'], audio: { encoding: 'pcm_s16le', channels: 1, sampleRates: [48000], maxChunkBytes: 65536 },
    } }));
    TestBed.configureTestingModule({ providers: [TranscriptionLive, { provide: Api, useValue: { get, post } }] });
    live = TestBed.inject(TranscriptionLive);
    await live.load();
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    replacements.splice(0).reverse().forEach(restore => restore());
  });

  function enableRecording(maxRecordingSeconds = 2400): void {
    live.config.update(config => ({
      ...config!, history: { recordingRate: 16000, maxRecordingSeconds },
      audio: { ...config!.audio, sampleRates: [48000, 16000] },
    }));
    replace(URL, 'createObjectURL', jest.fn().mockReturnValue('blob:local'));
    replace(URL, 'revokeObjectURL', jest.fn());
  }

  const word = { type: 'word', start_time: 0, end_time: 0.2, alternatives: [{ content: 'Hola', confidence: 0.87 }] };

  it('appends PCM and offsets only confirmed tokens across stops, including the last frame', async () => {
    enableRecording();
    for (let i = 0; i < 2; i++) {
      await live.start('es');
      webSocket.receive({ message: 'RecognitionStarted' });
      port.onmessage!({ data: { pcm: new ArrayBuffer(32000), final: false } });
      webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'Provisional' }, results: [word] });
      const done = live.stop();
      port.onmessage!({ data: { pcm: new ArrayBuffer(32), final: true } });
      webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Hola' }, results: [word] });
      webSocket.receive({ message: 'EndOfTranscript' });
      await done;
    }
    expect(live.snapshot().results).toEqual([word, { ...word, start_time: 1.001, end_time: 1.001 + 0.2 }]);
    expect(live.duration()).toBeCloseTo(2.002);
    expect(live.audioUrl()).toBe('blob:local');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(1);
    post.mockReturnValueOnce(of({ data: { id: 'job', hasAudio: true } }));
    await live.save('es', 'Clase');
    const [path, body] = post.mock.calls[2];
    expect(path).toBe('/api/transcription/realtime/history');
    expect(JSON.parse(body.get('draft')).results).toEqual(live.snapshot().results);
    expect(body.get('audio')).toMatchObject({ type: 'audio/wav', size: 44 + 32032 * 2 });
    live.clearTranscript();
    expect(live.audioUrl()).toBe('');
    expect(URL.revokeObjectURL).toHaveBeenCalledTimes(2);
    expect(live.snapshot().results).toEqual([]);
  });

  it('does not resume or save a text draft without its recording', async () => {
    enableRecording();
    live.restore('Texto anterior');
    expect(live.missingRecording()).toBe(true);
    await live.start('es');
    await live.save('es', 'Texto anterior');
    expect(getUserMedia).not.toHaveBeenCalled();
    expect(post).not.toHaveBeenCalled();
  });

  it('keeps the recording in memory on disconnect and retries when the server omits the audio', async () => {
    enableRecording();
    await live.start('es');
    webSocket.receive({ message: 'RecognitionStarted' });
    port.onmessage!({ data: { pcm: new ArrayBuffer(16000), final: false } });
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Hola' }, results: [word] });
    webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'otro' }, results: [word] });
    live.connectionLost();
    expect(live.interrupted()).toBe(true);
    expect(live.snapshot().results).toEqual([word]);
    expect(live.audioUrl()).toBe('blob:local');
    expect(post).toHaveBeenCalledTimes(1);
    post.mockReturnValueOnce(of({ data: { id: 'saved', hasAudio: false } }));
    await expect(live.save('es', 'Interrumpida')).rejects.toThrow();
    expect(live.saved()).toBeNull();
    post.mockReturnValueOnce(of({ data: { id: 'saved', hasAudio: true } }));
    await live.save('es', 'Interrumpida');
    const body = post.mock.calls[1][1];
    expect(body.get('audio').size).toBe(16044);
    expect(JSON.parse(body.get('draft'))).toMatchObject({ results: [word], interrupted: true, durationSeconds: 0.5 });
    expect(post.mock.calls[2][1].get('draft')).toBe(body.get('draft'));
    expect(post.mock.calls[2][1].get('audio').size).toBe(16044);
  });

  it('drains and stops when the recording limit is reached', async () => {
    enableRecording(1);
    await live.start('es');
    webSocket.receive({ message: 'RecognitionStarted' });
    port.onmessage!({ data: { pcm: new ArrayBuffer(32010), final: false } });
    expect(webSocket.send.mock.calls[0][0].byteLength).toBe(32000);
    expect(live.state()).toBe('finishing');
    port.onmessage!({ data: { pcm: new ArrayBuffer(200), final: true } });
    webSocket.receive({ message: 'EndOfTranscript' });
    expect(live.recordingFull()).toBe(true);
    expect(live.duration()).toBe(1);
    expect(live.audioUrl()).toBeTruthy();
    live.clearTranscript();
    expect(live.recordingFull()).toBe(false);
  });

  it('encodes a playable mono WAV without duplicating samples across previews', async () => {
    const recording = new LiveRecording({ recordingRate: 16000, maxRecordingSeconds: 1 });
    recording.append(new Uint8Array([1, 2]).buffer);
    expect(recording.wav()?.size).toBe(46);
    recording.append(new Uint8Array([3, 4]).buffer);
    const reader = new FileReader();
    const bytes = await new Promise<ArrayBuffer>((resolve, reject) => {
      reader.onload = () => resolve(reader.result as ArrayBuffer);
      reader.onerror = reject;
      reader.readAsArrayBuffer(recording.wav()!);
    });
    const header = new DataView(bytes);
    expect(header.getUint32(24, true)).toBe(16000);
    expect(header.getUint32(40, true)).toBe(4);
    expect([...new Uint8Array(bytes, 44)]).toEqual([1, 2, 3, 4]);
  });

  it('waits for recognition, sends audio, and drains the final text before closing', async () => {
    expect(getUserMedia).not.toHaveBeenCalled();
    await live.start('es');
    expect(post).toHaveBeenCalledWith('/api/transcription/realtime/session', { language: 'es', sampleRate: 48000 });
    expect(new URL(webSocket.url).pathname).toBe('/api/transcription/realtime/stream');
    expect(connectSource).not.toHaveBeenCalled();

    webSocket.receive({ message: 'RecognitionStarted' });
    expect(live.state()).toBe('live');
    port.onmessage!({ data: { pcm: new ArrayBuffer(2), final: false } });
    expect(webSocket.send).toHaveBeenCalledWith(expect.any(ArrayBuffer));
    webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'Hol' } });
    webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'Hola' } });
    expect(live.partial()).toBe('Hola');

    const stopped = live.stop();
    expect(live.state()).toBe('finishing');
    expect(micStop).toHaveBeenCalled();
    expect(port.postMessage).toHaveBeenCalledWith('flush');
    expect(webSocket.close).not.toHaveBeenCalled();
    port.onmessage!({ data: { pcm: new ArrayBuffer(2), final: true } });
    expect(webSocket.send).toHaveBeenNthCalledWith(2, expect.any(ArrayBuffer));
    expect(webSocket.send).toHaveBeenLastCalledWith('{"message":"EndOfStream"}');
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Hola.' } });
    expect(live.state()).toBe('finishing');
    webSocket.receive({ message: 'EndOfTranscript' });
    await stopped;

    expect(live.final()).toEqual(['Hola.']);
    expect(live.canSave()).toBe(false);
    expect(live.audioUrl()).toBe('');
    await live.save('es', 'Sin historial');
    expect(post).toHaveBeenCalledTimes(1);
    expect(live.partial()).toBe('');
    expect(live.state()).toBe('idle');
    expect(closeContext).toHaveBeenCalled();
  });

  it('releases the microphone on a cut and retains only the confirmed text across sessions', async () => {
    await live.start('en');
    webSocket.receive({ message: 'RecognitionStarted' });
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'First.' } });
    webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'Unconfirmed' } });
    webSocket.onclose!({ code: 1006 });
    expect(live.state()).toBe('error');
    expect(live.final()).toEqual(['First.']);
    expect(live.partial()).toBe('');
    expect(micStop).toHaveBeenCalled();

    await live.start('en');
    expect(post).toHaveBeenCalledTimes(2);
    expect(live.final()).toEqual(['First.']);
  });

  it('keeps a late final when the connection drops before EndOfTranscript and ignores stale events', async () => {
    await live.start('es');
    webSocket.receive({ message: 'RecognitionStarted' });
    const staleMessage = webSocket.onmessage!;
    const stopped = live.stop();
    port.onmessage!({ data: { pcm: new ArrayBuffer(0), final: true } });
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Última frase.' } });
    webSocket.receive({ message: 'AddPartialTranscript', metadata: { transcript: 'Dato provisional' } });
    live.connectionLost();
    await stopped;

    expect(live.state()).toBe('error');
    expect(live.issue()).toContain('Se perdió la conexión');
    expect(live.partial()).toBe('');
    expect(webSocket.close).toHaveBeenCalled();
    await live.start('es');
    webSocket.receive({ message: 'RecognitionStarted' });
    staleMessage({ data: JSON.stringify({ message: 'AddTranscript', metadata: { transcript: 'Duplicada.' } }) });
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Continuación.' } });
    expect(live.final()).toEqual(['Última frase.', 'Continuación.']);
  });

  it('sends one end signal and releases the microphone if the worklet and relay stop responding', async () => {
    jest.useFakeTimers();
    try {
      await live.start('es');
      webSocket.receive({ message: 'RecognitionStarted' });
      webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Confirmado.' } });
      const stops = [live.stop(), live.stop()];
      jest.advanceTimersByTime(500);
      expect(webSocket.send).toHaveBeenCalledWith('{"message":"EndOfStream"}');
      port.onmessage!({ data: { pcm: new ArrayBuffer(2), final: true } });
      expect(webSocket.send).toHaveBeenCalledTimes(1);
      jest.advanceTimersByTime(17000);
      await Promise.all(stops);
      expect(micStop).toHaveBeenCalled();
      expect(live.state()).toBe('error');
      expect(live.final()).toEqual(['Confirmado.']);
      expect(live.issue()).toContain('último fragmento');
    } finally {
      jest.useRealTimers();
    }
  });

  it('releases permission granted after cancellation without opening a session', async () => {
    let grant!: (stream: object) => void;
    getUserMedia.mockReturnValueOnce(new Promise(resolve => { grant = resolve; }));
    const starting = live.start('es');
    live.stop();
    grant({ getTracks: () => [{ stop: micStop }] });
    await starting;

    expect(live.state()).toBe('idle');
    expect(micStop).toHaveBeenCalledTimes(1);
    expect(post).not.toHaveBeenCalled();
  });
});
