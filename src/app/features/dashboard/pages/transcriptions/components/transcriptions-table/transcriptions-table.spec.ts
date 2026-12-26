import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Transcriptions as TranscriptionsService } from '../../../../../../core/services/transcriptions/transcriptions';
import { TranscriptionsTable } from './transcriptions-table';
import { ToastService } from '../../../../../../core/services/toast/toast';
import { TranscriptionJob } from '../../../../../../core/services/transcriptions/transcriptions.types';

describe('TranscriptionsTable', () => {
  let component: TranscriptionsTable;
  let fixture: ComponentFixture<TranscriptionsTable>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TranscriptionsTable],
      providers: [
        {
          provide: TranscriptionsService,
          useValue: {
            formatFileSize: jest.fn((bytes: string) => bytes),
            formatDuration: jest.fn((seconds: number) => `${seconds}`),
            getStatusName: jest.fn((statusId: number) => `${statusId}`),
            getLanguageName: jest.fn((languageCode: string) => languageCode),
            getJobMediaUrl: jest.fn(),
            recordMediaDuration: jest.fn(),
          }
        },
        {
          provide: ToastService,
          useValue: {
            error: jest.fn(),
          },
        }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(TranscriptionsTable);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  const firstJob: TranscriptionJob = {
    id: 'first', title: 'Entrevista', originalFilename: 'entrevista.wav', statusId: 3,
    createdAt: '2026-01-01', updatedAt: '2026-01-01', userId: 'user', referenceId: 'ref',
    durationSeconds: 120, fileSize: 4000, language: 'es', errorMessage: null, metadata: null, deletedAt: null,
  };
  const secondJob = { ...firstJob, id: 'second', title: 'Otra entrevista' };
  const media = { mediaUrl: '/sample.wav', expiresIn: 900, mimeType: 'audio/wav', mediaType: 'audio' };

  it('labels interrupted live text without requesting a media URL', async () => {
    const job = { ...firstJob, metadata: { source: 'realtime', hasAudio: false, interrupted: true } };
    component.jobs = [job];
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Solo texto');
    expect(fixture.nativeElement.textContent).toContain('Interrumpida');
    expect(fixture.nativeElement.querySelector('[aria-label^="Reproducir"]')).toBeNull();
    await component.playJobMedia(job);
    expect(TestBed.inject(TranscriptionsService).getJobMediaUrl).not.toHaveBeenCalled();
  });

  it('keeps the last selection when the first URL arrives late', async () => {
    const getUrl = TestBed.inject(TranscriptionsService).getJobMediaUrl as jest.Mock;
    let finishFirst!: (value: typeof media) => void;
    getUrl.mockImplementationOnce(() => new Promise(resolve => finishFirst = resolve)).mockResolvedValueOnce(media);
    const first = component.playJobMedia(firstJob);
    await component.playJobMedia(secondJob);
    finishFirst(media);
    await first;
    expect(component.activeMedia()?.jobId).toBe('second');
    expect(component.loadingMediaJobId()).toBeNull();
  });

  it('measures only the selected video without preloading the other rows', async () => {
    const api = TestBed.inject(TranscriptionsService);
    const videoJob = { ...firstJob, durationSeconds: 0 };
    fixture.componentRef.setInput('jobs', [videoJob, secondJob]);
    fixture.detectChanges();
    expect(api.getJobMediaUrl).not.toHaveBeenCalled();
    (api.getJobMediaUrl as jest.Mock).mockResolvedValue({ ...media, mimeType: 'video/mp4', mediaType: 'video' });
    await component.playJobMedia(videoJob);
    fixture.detectChanges();
    const player: HTMLVideoElement = fixture.nativeElement.querySelector('video');
    jest.spyOn(player, 'pause').mockImplementation(() => {});
    Object.defineProperty(player, 'duration', { value: 42.3 });
    player.dispatchEvent(new Event('durationchange'));
    expect(api.recordMediaDuration).toHaveBeenCalledWith(videoJob.id, 42.3);
    expect(api.getJobMediaUrl).toHaveBeenCalledTimes(1);
  });

  it('ignores a late response after the panel closes', async () => {
    (TestBed.inject(TranscriptionsService).getJobMediaUrl as jest.Mock).mockResolvedValue(media);
    const loading = component.playJobMedia(firstJob);
    component.closePreview();
    await loading;
    expect(component.selected()).toBeNull();
    expect(component.activeMedia()).toBeNull();
  });

  it('passes the paused position only when opening the matching job', async () => {
    (TestBed.inject(TranscriptionsService).getJobMediaUrl as jest.Mock).mockResolvedValue(media);
    fixture.componentRef.setInput('jobs', [firstJob, secondJob]);
    fixture.detectChanges();
    await component.playJobMedia(firstJob);
    fixture.detectChanges();
    const player: HTMLAudioElement = fixture.nativeElement.querySelector('.preview audio');
    jest.spyOn(player, 'pause').mockImplementation(() => {});
    player.currentTime = 20;
    player.playbackRate = 1.5;
    const emit = jest.spyOn(component.viewJob, 'emit');
    component.onViewJob(firstJob);
    expect(emit).toHaveBeenCalledWith({ job: firstJob, preview: { jobId: 'first', seconds: 20, rate: 1.5, playing: false } });
    component.onViewJob(secondJob);
    expect(emit).toHaveBeenLastCalledWith({ job: secondJob, preview: undefined });
    fixture.componentRef.setInput('jobs', [secondJob]);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.preview')).toBeNull();
  });
});

