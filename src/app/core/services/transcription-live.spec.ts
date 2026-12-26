import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { TranscriptionLive } from './transcription-live';
import { Api } from './api/api';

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
      sampleRate = 48000;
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
