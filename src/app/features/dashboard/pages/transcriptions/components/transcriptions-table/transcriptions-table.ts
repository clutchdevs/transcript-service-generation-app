import { Component, Input, Output, EventEmitter, inject, signal, ElementRef, ViewChild, OnChanges, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Button } from '../../../../../../shared/components/ui/button/button';
import { liveInfo, MediaUrlResponse, PreviewPosition, TranscriptionJob } from '../../../../../../core/services/transcriptions/transcriptions.types';
import { Transcriptions as TranscriptionsService } from '../../../../../../core/services/transcriptions/transcriptions';
import { ToastService } from '../../../../../../core/services/toast/toast';

export interface OpenTranscription {
  job: TranscriptionJob;
  preview?: PreviewPosition;
}

type ActiveMedia = MediaUrlResponse & {
  jobId: string;
  retried: boolean;
};

@Component({
  selector: 'app-transcriptions-table',
  standalone: true,
  imports: [CommonModule, Button],
  templateUrl: './transcriptions-table.html',
  styleUrl: './transcriptions-table.scss'
})
export class TranscriptionsTable implements OnChanges, OnDestroy {
  @Input() jobs: TranscriptionJob[] = [];
  readonly liveInfo = liveInfo;

  private transcriptionsService = inject(TranscriptionsService);
  private toast = inject(ToastService);

  @ViewChild('player') private player?: ElementRef<HTMLMediaElement>;
  private selection = 0;
  private resumeAt = 0;
  private startPlaying = true;
  private rate = 1;
  readonly selected = signal<TranscriptionJob | null>(null);
  readonly playing = signal(false);
  readonly activeMedia = signal<ActiveMedia | null>(null);
  readonly loadingMediaJobId = signal<string | null>(null);
  readonly unavailableMediaJobIds = signal<Set<string>>(new Set());

  @Output() viewJob = new EventEmitter<OpenTranscription>();
  @Output() deleteJob = new EventEmitter<TranscriptionJob>();

  formatFileSize(bytes: string | number): string {
    return this.transcriptionsService.formatFileSize(bytes);
  }

  formatDuration(job: TranscriptionJob): string {
    return this.transcriptionsService.formatDuration(job.durationSeconds, job.id);
  }

  updateDuration(job: TranscriptionJob, player: HTMLMediaElement): void {
    if (this.activeMedia()?.jobId === job.id && this.player?.nativeElement === player) {
      this.transcriptionsService.recordMediaDuration(job.id, player.duration);
    }
  }

  getStatusName(statusId: number): string {
    return this.transcriptionsService.getStatusName(statusId);
  }

  getLanguageName(languageCode: string): string {
    return this.transcriptionsService.getLanguageName(languageCode);
  }

  onViewJob(job: TranscriptionJob): void {
    const media = this.player?.nativeElement;
    const preview = this.selected()?.id === job.id && media && this.activeMedia()
      ? { jobId: job.id, seconds: media.currentTime, playing: !media.paused && !media.ended, rate: media.playbackRate }
      : undefined;
    this.viewJob.emit({ job, preview });
  }

  onDeleteJob(job: TranscriptionJob): void {
    this.deleteJob.emit(job);
  }

  ngOnChanges(): void {
    const selected = this.selected();
    if (!selected) return;
    const current = this.jobs.find(job => job.id === selected.id);
    if (current?.statusId === 3) this.selected.set(current);
    else this.closePreview();
  }

  ngOnDestroy(): void {
    this.closePreview();
  }

  closePreview(): void {
    this.selection++;
    this.player?.nativeElement.pause();
    this.selected.set(null);
    this.activeMedia.set(null);
    this.loadingMediaJobId.set(null);
    this.playing.set(false);
  }

  async playJobMedia(job: TranscriptionJob): Promise<void> {
    if (liveInfo(job)?.hasAudio === false) return;
    if (job.statusId !== 3 || this.loadingMediaJobId() === job.id) return;
    const player = this.player?.nativeElement;
    if (this.selected()?.id === job.id && player && this.activeMedia()) {
      if (player.paused) await this.tryPlay(player);
      else player.pause();
      return;
    }
    this.closePreview();
    this.selected.set(job);
    this.resumeAt = 0;
    this.startPlaying = true;
    this.rate = 1;
    await this.loadJobMedia(job, false);
  }

  onReady(player: HTMLMediaElement): void {
    if (this.player?.nativeElement !== player) return;
    player.playbackRate = this.rate;
    player.currentTime = this.resumeAt;
    if (this.startPlaying) void this.tryPlay(player);
  }

  private async tryPlay(player: HTMLMediaElement): Promise<void> {
    try {
      await player.play();
    } catch {
      // Native controls remain available when the browser requires a second gesture.
    }
  }

  async onMediaElementError(job: TranscriptionJob, player: HTMLMediaElement): Promise<void> {
    const media = this.activeMedia();
    if (media?.jobId !== job.id || this.player?.nativeElement !== player) return;
    if (media.retried) {
      this.closePreview();
      this.toast.error('No pudimos reproducir este archivo.');
      return;
    }
    this.resumeAt = player.currentTime;
    this.startPlaying = this.playing() || player.readyState === 0;
    this.rate = player.playbackRate;
    this.activeMedia.set(null);
    await this.loadJobMedia(job, true);
  }

  isMediaUnavailable(jobId: string): boolean {
    return this.unavailableMediaJobIds().has(jobId);
  }

  private async loadJobMedia(job: TranscriptionJob, retried: boolean): Promise<void> {
    const selection = this.selection;
    this.loadingMediaJobId.set(job.id);
    try {
      const media = await this.transcriptionsService.getJobMediaUrl(job.id);
      if (selection !== this.selection) return;
      this.activeMedia.set({ ...media, jobId: job.id, retried });
    } catch (error) {
      if (selection !== this.selection) return;
      this.closePreview();
      if (this.getErrorStatus(error) === 410) {
        this.unavailableMediaJobIds.update(ids => new Set(ids).add(job.id));
      } else {
        this.toast.error('No pudimos cargar el archivo para reproducirlo.');
      }
    } finally {
      if (selection === this.selection) this.loadingMediaJobId.set(null);
    }
  }

  private getErrorStatus(error: unknown): number | null {
    return typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : null;
  }
}
