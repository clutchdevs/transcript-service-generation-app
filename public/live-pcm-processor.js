class LivePcmProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.frameBytes = Math.round(sampleRate / 25) * 2;
    this.frame = new DataView(new ArrayBuffer(this.frameBytes));
    this.offset = 0;
    this.stopped = false;
    this.port.onmessage = event => {
      if (event.data !== 'flush') return;
      this.stopped = true;
      const tail = this.frame.buffer.slice(0, this.offset);
      this.port.postMessage({ pcm: tail, final: true }, [tail]);
    };
  }

  process(inputs) {
    if (this.stopped) return false;
    const samples = inputs[0]?.[0];
    if (!samples) return true;

    for (const sample of samples) {
      const clipped = Math.max(-1, Math.min(1, sample));
      this.frame.setInt16(this.offset, clipped < 0 ? clipped * 32768 : clipped * 32767, true);
      this.offset += 2;
      if (this.offset === this.frameBytes) {
        const pcm = this.frame.buffer;
        this.port.postMessage({ pcm, final: false }, [pcm]);
        this.frame = new DataView(new ArrayBuffer(this.frameBytes));
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('live-pcm', LivePcmProcessor);
