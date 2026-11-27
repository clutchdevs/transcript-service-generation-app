import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';

import { Transcriptions } from './transcriptions';
import { environment } from '../../../../environments/environment';

describe('Transcriptions', () => {
  let service: Transcriptions;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting()
      ]
    });
    service = TestBed.inject(Transcriptions);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should be created', () => {
    expect(service).toBeTruthy();
  });

  it.each([undefined, null, 0, -1, Infinity, NaN])('labels an unavailable duration (%s)', value => {
    expect(service.formatDuration(value, 'video')).toBe('Duración no disponible');
  });

  it('retains a reliable measurement for its job across views', () => {
    service.recordMediaDuration('video', 65.8);
    service.recordMediaDuration('video', Infinity);
    expect(service.formatDuration(0, 'video')).toBe('1:05');
    expect(service.formatDuration(0, 'unopened')).toBe('Duración no disponible');
    expect(service.formatDuration(3601, 'audio')).toBe('1:00:01');
    expect(service.formatDuration(0.3, 'short')).toBe('<1 s');
  });

  it('should get a job by id and normalize backend fields', async () => {
    const promise = service.getJobById('job-1');
    const req = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1`);

    expect(req.request.method).toBe('GET');
    req.flush({
      statusCode: 200,
      message: 'OK',
      data: {
        id: 'job-1',
        createdAt: '2026-01-01T00:00:00.000Z',
        updatedAt: '2026-01-01T00:00:00.000Z',
        userId: 'user-1',
        referenceId: 'ref-1',
        title: 'Audio',
        originalFilename: 'audio.mp3',
        fileSize: 1234567,
        durationSeconds: 10,
        language: 'es',
        statusId: 5,
        errorMessage: 'Canceled by user',
        metadata: null,
        deletedAt: null,
      },
    });

    await expect(promise).resolves.toMatchObject({
      id: 'job-1',
      fileSize: '1234567',
      isDeleted: false,
      statusId: 5,
    });
  });

  it('should call Epic A mutation endpoints', async () => {
    const deletePromise = service.deleteJob('job-1');
    const deleteReq = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1`);
    expect(deleteReq.request.method).toBe('DELETE');
    deleteReq.flush({ statusCode: 200, message: 'Job deleted', data: { jobId: 'job-1' } });
    await expect(deletePromise).resolves.toEqual({ jobId: 'job-1' });

    const titlePromise = service.updateJobTitle('job-1', 'Nuevo titulo');
    const titleReq = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1`);
    expect(titleReq.request.method).toBe('PATCH');
    expect(titleReq.request.body).toEqual({ title: 'Nuevo titulo' });
    titleReq.flush({ statusCode: 200, data: jobResponse({ title: 'Nuevo titulo' }) });
    await expect(titlePromise).resolves.toMatchObject({ title: 'Nuevo titulo' });

    const cancelPromise = service.cancelJob('job-1');
    const cancelReq = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1/cancel`);
    expect(cancelReq.request.method).toBe('POST');
    cancelReq.flush({ statusCode: 200, data: jobResponse({ statusId: 5 }) });
    await expect(cancelPromise).resolves.toMatchObject({ statusId: 5 });
  });

  it('should save edited transcript results', async () => {
    const payload = {
      editedTranscript: {
        results: [
          {
            alternatives: [{ content: 'Edited', confidence: 1, language: 'en', speaker: 'UU' }],
            start_time: 0,
            end_time: 1,
            type: 'word' as const,
          },
        ],
      },
    };

    const promise = service.saveEditedTranscript('job-1', payload);
    const req = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1/edited-transcript`);

    expect(req.request.method).toBe('PUT');
    expect(req.request.body).toEqual(payload);
    req.flush({ statusCode: 200, message: 'Edited transcript saved' });

    await expect(promise).resolves.toEqual({ statusCode: 200, message: 'Edited transcript saved' });
  });

  it('should get media url for a job', async () => {
    const promise = service.getJobMediaUrl('job-1');
    const req = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1/media-url`);

    expect(req.request.method).toBe('GET');
    req.flush({
      statusCode: 200,
      message: 'OK',
      data: {
        mediaUrl: 'https://storage.example.com/audio.mp3?token=secret',
        expiresIn: 900,
        mediaType: 'audio',
        mimeType: 'audio/mpeg',
      },
    });

    await expect(promise).resolves.toEqual({
      mediaUrl: 'https://storage.example.com/audio.mp3?token=secret',
      expiresIn: 900,
      mediaType: 'audio',
      mimeType: 'audio/mpeg',
    });
  });

  it('should reject application-level 410 media url responses', async () => {
    const promise = service.getJobMediaUrl('job-1');
    const req = httpMock.expectOne(`${environment.apiUrl}/api/transcription/jobs/job-1/media-url`);

    req.flush({
      statusCode: 410,
      message: 'Original media is no longer available for this job',
    });

    await expect(promise).rejects.toMatchObject({
      status: 410,
      message: 'Original media is no longer available for this job',
    });
  });
});

function jobResponse(overrides: Partial<ReturnType<typeof baseJob>> = {}) {
  return {
    ...baseJob(),
    ...overrides,
  };
}

function baseJob() {
  return {
    id: 'job-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    userId: 'user-1',
    referenceId: 'ref-1',
    title: 'Audio',
    originalFilename: 'audio.mp3',
    fileSize: '1024',
    durationSeconds: 10,
    language: 'es',
    statusId: 3,
    errorMessage: null,
    metadata: null,
    deletedAt: null,
  };
}
