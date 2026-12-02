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

    live.stop();
    expect(micStop).toHaveBeenCalled();
    expect(port.postMessage).toHaveBeenCalledWith('flush');
    expect(webSocket.close).not.toHaveBeenCalled();
    port.onmessage!({ data: { pcm: new ArrayBuffer(2), final: true } });
    expect(webSocket.send).toHaveBeenLastCalledWith('{"message":"EndOfStream"}');
    webSocket.receive({ message: 'AddTranscript', metadata: { transcript: 'Hola.' } });
    webSocket.receive({ message: 'EndOfTranscript' });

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
