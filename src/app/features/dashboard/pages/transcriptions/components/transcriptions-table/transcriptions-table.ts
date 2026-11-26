import { Component, Input, Output, EventEmitter, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Button } from '../../../../../../shared/components/ui/button/button';
import { MediaUrlResponse, TranscriptionJob } from '../../../../../../core/services/transcriptions/transcriptions.types';
import { Transcriptions as TranscriptionsService } from '../../../../../../core/services/transcriptions/transcriptions';
import { ToastService } from '../../../../../../core/services/toast/toast';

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
export class TranscriptionsTable {
  @Input() jobs: TranscriptionJob[] = [];

  private transcriptionsService = inject(TranscriptionsService);
  private toast = inject(ToastService);

  readonly activeMedia = signal<ActiveMedia | null>(null);
  readonly loadingMediaJobId = signal<string | null>(null);
  readonly unavailableMediaJobIds = signal<Set<string>>(new Set());

  @Output() viewJob = new EventEmitter<TranscriptionJob>();
  @Output() deleteJob = new EventEmitter<TranscriptionJob>();

  formatFileSize(bytes: string | number): string {
    return this.transcriptionsService.formatFileSize(bytes);
  }

  formatDuration(seconds: number): string {
    return this.transcriptionsService.formatDuration(seconds);
  }

  getStatusName(statusId: number): string {
    return this.transcriptionsService.getStatusName(statusId);
  }

  getLanguageName(languageCode: string): string {
    return this.transcriptionsService.getLanguageName(languageCode);
  }

  onViewJob(job: TranscriptionJob): void {
    this.viewJob.emit(job);
  }

  onDeleteJob(job: TranscriptionJob): void {
    this.deleteJob.emit(job);
  }

  async playJobMedia(job: TranscriptionJob): Promise<void> {
    if (job.statusId !== 3 || this.loadingMediaJobId() === job.id) {
      return;
    }

    this.loadingMediaJobId.set(job.id);
    await this.loadJobMedia(job, false);
    this.loadingMediaJobId.set(null);
  }

  async onMediaElementError(job: TranscriptionJob): Promise<void> {
    const activeMedia = this.activeMedia();
    if (activeMedia?.jobId !== job.id || activeMedia.retried) {
      this.toast.error('No pudimos reproducir este archivo. Prueba desde el detalle.');
      return;
    }

    await this.loadJobMedia(job, true);
  }

  isMediaUnavailable(jobId: string): boolean {
    return this.unavailableMediaJobIds().has(jobId);
  }

  private async loadJobMedia(job: TranscriptionJob, retried: boolean): Promise<void> {
    try {
      const media = await this.transcriptionsService.getJobMediaUrl(job.id);
      this.activeMedia.set({ ...media, jobId: job.id, retried });
      this.unavailableMediaJobIds.update((jobIds) => {
        const nextJobIds = new Set(jobIds);
        nextJobIds.delete(job.id);
        return nextJobIds;
      });
    } catch (error) {
      if (this.getErrorStatus(error) === 410) {
        this.unavailableMediaJobIds.update((jobIds) => new Set(jobIds).add(job.id));
        if (this.activeMedia()?.jobId === job.id) {
          this.activeMedia.set(null);
        }
        return;
      }

      this.toast.error('No pudimos cargar el archivo para reproducirlo.');
    }
  }

  private getErrorStatus(error: unknown): number | null {
    return typeof error === 'object' && error !== null && 'status' in error
      ? Number((error as { status?: unknown }).status)
      : null;
  }
}

