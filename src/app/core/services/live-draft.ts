import { TranscriptResult } from './transcriptions/transcriptions.types';

export interface LiveHistoryConfig {
  recordingRate: number;
  maxRecordingSeconds: number;
}

export interface LiveDraft {
  draftId: string;
  durationSeconds: number;
  interrupted: boolean;
  results: TranscriptResult[];
}

export interface SavedLiveJob {
  id: string;
  hasAudio: boolean;
}

// Each connection starts at zero. Use the length of PCM actually sent, excluding
// everything between Stop and Continue (including time waiting for late words).
export function offsetResults(results: TranscriptResult[], offset: number): TranscriptResult[] {
  return results.map(result => ({
    ...result,
    start_time: result.start_time + offset,
    end_time: result.end_time + offset,
    ...(result.written_form && { written_form: offsetResults(result.written_form, offset) }),
    ...(result.spoken_form && { spoken_form: offsetResults(result.spoken_form, offset) }),
  }));
}

// Older sessionStorage drafts and providers without word timings remain editable.
export function untimedResults(text: string): TranscriptResult[] {
  return text.trim().split(/\s+/).filter(Boolean).map(content => ({
    type: 'word', start_time: 0, end_time: 0, untimed: true, alternatives: [{ content }],
  }));
}

/** Reuse the exact mono PCM sent to recognition, including the final short frame. */
export class LiveRecording {
  private chunks: Blob[] = [];
  private frames: ArrayBuffer[] = [];
  private bytes = 0;
  private readonly maxBytes: number;

  constructor(private readonly config: LiveHistoryConfig) {
    this.maxBytes = config.maxRecordingSeconds * config.recordingRate * 2;
  }

  get full(): boolean {
    return this.bytes >= this.maxBytes;
  }

  append(frame: ArrayBuffer): ArrayBuffer {
    const room = this.maxBytes - this.bytes;
    const pcm = frame.byteLength <= room ? frame : frame.slice(0, room);
    if (pcm.byteLength) {
      this.bytes += pcm.byteLength;
      this.frames.push(pcm);
      if (this.frames.length >= 125) this.flush();
    }
    return pcm;
  }

  wav(): Blob | null {
    if (!this.bytes) return null;
    this.flush();
    const header = new DataView(new ArrayBuffer(44));
    const rate = this.config.recordingRate;
    header.setUint32(0, 0x52494646); // RIFF
    header.setUint32(4, this.bytes + 36, true);
    header.setUint32(8, 0x57415645); // WAVE
    header.setUint32(12, 0x666d7420); // fmt
    header.setUint32(16, 16, true);
    header.setUint16(20, 1, true);
    header.setUint16(22, 1, true);
    header.setUint32(24, rate, true);
    header.setUint32(28, rate * 2, true);
    header.setUint16(32, 2, true);
    header.setUint16(34, 16, true);
    header.setUint32(36, 0x64617461); // data
    header.setUint32(40, this.bytes, true);
    return new Blob([header, ...this.chunks], { type: 'audio/wav' });
  }

  private flush(): void {
    if (!this.frames.length) return;
    this.chunks.push(new Blob(this.frames));
    this.frames = [];
  }
}
