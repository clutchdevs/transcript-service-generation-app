import { ComponentFixture, TestBed } from '@angular/core/testing';
import { signal, WritableSignal } from '@angular/core';
import { provideRouter, ActivatedRoute } from '@angular/router';
import { of } from 'rxjs';
import { AppSettingsService, DEFAULT_APP_SETTINGS } from '../../../../core/services/app-settings/app-settings';

import { TranscriptionDetail } from './transcription-detail';
import { Transcriptions } from '../../../../core/services/transcriptions/transcriptions';
import { Auth } from '../../../../core/services/auth/auth';
import { NavigationService } from '../../../../core/services/navigation/navigation';
import { TranscriptionEventsCoordinatorService } from '../../../../core/services/transcription-events/transcription-events-coordinator';
import { TranscriptionJob } from '../../../../core/services/transcriptions/transcriptions.types';

const mockJob = {
  id: 'test-job-id',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  userId: 'user-1',
  referenceId: 'ref-1',
  title: 'Audio de prueba',
  originalFilename: 'audio.mp3',
  filePath: 'uploads/audio.mp3',
  fileSize: '1024',
  durationSeconds: 10,
  language: 'es',
  statusId: 3,
  transcriptionText: 'Texto de transcripción inicial',
  confidenceScore: null,
  wordCount: null,
  processingStartedAt: null,
  processingCompletedAt: null,
  errorMessage: null,
  metadata: {
    results: [
      {
        alternatives: [{ content: 'Texto', confidence: 0.96, language: 'es', speaker: 'S1' }],
        start_time: 0,
        end_time: 0.4,
        type: 'word',
      },
      {
        alternatives: [{ content: 'inicial', confidence: 0.72, language: 'es', speaker: 'S1' }],
        start_time: 0.5,
        end_time: 1,
        type: 'word',
      },
      {
        alternatives: [{ content: '.', confidence: 1, language: 'es', speaker: 'S1' }],
        start_time: 1,
        end_time: 1,
        type: 'punctuation',
        attaches_to: 'previous',
      },
    ],
  },
  isDeleted: false,
  deletedAt: null,
};

describe('TranscriptionDetail', () => {
  let component: TranscriptionDetail;
  let fixture: ComponentFixture<TranscriptionDetail>;
  let transcriptionsMock: {
    getJobById: jest.Mock;
    updateJobTitle: jest.Mock;
    deleteJob: jest.Mock;
    cancelJob: jest.Mock;
    getJobTranscript: jest.Mock;
    getJobTranscriptData: jest.Mock;
    saveEditedTranscript: jest.Mock;
    getJobMediaUrl: jest.Mock;
    formatFileSize: jest.Mock;
    formatDuration: jest.Mock;
    recordMediaDuration: jest.Mock;
    getStatusName: jest.Mock;
    getLanguageName: jest.Mock;
  };
  let currentJob: TranscriptionJob = mockJob;
  let lastEventSignal: WritableSignal<unknown>;
  let editorDefaults: typeof DEFAULT_APP_SETTINGS.editorDefaults;

  beforeEach(async () => {
    editorDefaults = { ...DEFAULT_APP_SETTINGS.editorDefaults };
    history.replaceState({ job: mockJob }, '', '/dashboard/transcriptions/test-job-id');


    currentJob = mockJob;
    lastEventSignal = signal(null);
    transcriptionsMock = {
      getJobById: jest.fn().mockImplementation(() => Promise.resolve(currentJob)),
      updateJobTitle: jest.fn().mockImplementation((_jobId: string, title: string) => Promise.resolve({ ...mockJob, title })),
      deleteJob: jest.fn().mockResolvedValue({ jobId: mockJob.id }),
      cancelJob: jest.fn().mockResolvedValue({ ...mockJob, statusId: 5 }),
      getJobTranscript: jest.fn().mockResolvedValue(''),
      saveEditedTranscript: jest.fn().mockResolvedValue({ statusCode: 200, message: 'Edited transcript saved' }),
      getJobMediaUrl: jest.fn().mockResolvedValue({
        mediaUrl: 'https://storage.example.com/audio.mp3?token=secret',
        expiresIn: 900,
        mediaType: 'audio',
        mimeType: 'audio/mpeg',
      }),
      getJobTranscriptData: jest.fn().mockResolvedValue({
        format: '2.9',
        job: {
          created_at: '2026-01-01T00:00:00.000Z',
          data_name: 'audio.mp3',
          duration: 10,
          id: 'ref-1',
        },
        metadata: {
          created_at: '2026-01-01T00:00:01.000Z',
          language_pack_info: {
            adapted: false,
            itn: true,
            language_description: 'Spanish',
            word_delimiter: ' ',
            writing_direction: 'left-to-right',
          },
          orchestrator_version: 'test',
          transcription_config: {
            language: 'es',
            operating_point: 'standard',
          },
          type: 'transcription',
        },
        results: [],
      }),
      formatFileSize: jest.fn().mockReturnValue('1 KB'),
      formatDuration: jest.fn().mockReturnValue('0:10'),
      recordMediaDuration: jest.fn(),
      getStatusName: jest.fn().mockReturnValue('Completado'),
      getLanguageName: jest.fn().mockReturnValue('Español'),
    };

    await TestBed.configureTestingModule({
      imports: [TranscriptionDetail],
      providers: [
        { provide: AppSettingsService, useValue: { load: () => ({ editorDefaults }) } },
        provideRouter([]),
        {
          provide: ActivatedRoute,
          useValue: {
            params: of({ id: 'test-job-id' }),
            snapshot: {
              params: { id: 'test-job-id' }
            }
          }
        },
        {
          provide: Transcriptions,
          useValue: transcriptionsMock
        },
        {
          provide: Auth,
          useValue: {
            user: jest.fn().mockReturnValue({ id: 'user-1', email: 'test@example.com', name: 'User' })
          }
        },
        {
          provide: NavigationService,
          useValue: {
            navigate: jest.fn(),
            goToDashboard: jest.fn(),
          }
        },
        {
          provide: TranscriptionEventsCoordinatorService,
          useValue: {
            lastEvent: lastEventSignal,
          },
        }
      ]
    })
    .compileComponents();

    fixture = TestBed.createComponent(TranscriptionDetail);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('opens a live text-only session in the editor without playback or an unavailable-file warning', async () => {
    currentJob = { ...mockJob, id: 'live', metadata: {
      ...mockJob.metadata, source: 'realtime', hasAudio: false, interrupted: true,
    } };
    await component.loadJob('live');
    fixture.detectChanges();
    const view = fixture.nativeElement as HTMLElement;
    expect(view.querySelector('.transport')).toBeNull();
    expect(view.querySelector('.reading-word')).toBeNull();
    expect(view.textContent).toContain('Interrumpida');
    expect(view.querySelector('.passage-text')?.textContent).toContain('Texto inicial.');
    component.setTranscriptMode('edited');
    fixture.detectChanges();
    expect(view.querySelectorAll('button.word')).toHaveLength(3);
    await component.listenAt(0);
    expect(transcriptionsMock.getJobMediaUrl).not.toHaveBeenCalled();
  });

  it('reads the corrected version first and lets the reader compare the original', async () => {
    currentJob = { ...mockJob, editedTranscript: { results: [
      { ...mockJob.metadata.results[0], alternatives: [{ content: 'Corregido', confidence: 1, speaker: 'S1', language: 'es' }] }
    ] } };
    const reader = TestBed.createComponent(TranscriptionDetail);
    reader.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    reader.detectChanges();
    expect(reader.componentInstance.transcriptMode()).toBe('corrected');
    const element: HTMLElement = reader.nativeElement;
    expect(element.querySelector('.passage-text')?.textContent?.trim()).toBe('Corregido');
    const version = element.querySelector<HTMLSelectElement>('select[aria-label="Versión de la transcripción"]')!;
    version.value = 'original';
    version.dispatchEvent(new Event('change'));
    reader.detectChanges();
    expect(reader.componentInstance.activeTranscript()).toBe('Texto inicial.');
    expect(transcriptionsMock.saveEditedTranscript).not.toHaveBeenCalled();
  });

  it('seeks to the last requested timestamp when the media becomes ready', async () => {
    const first = component.listenAt(1);
    await component.listenAt(5);
    await first;
    const audio = { currentTime: 0, duration: 10, play: jest.fn().mockResolvedValue(undefined) };
    component.mediaReady(audio as unknown as HTMLMediaElement);
    expect(transcriptionsMock.getJobMediaUrl).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(5);
    expect(audio.play).toHaveBeenCalledTimes(1);
  });

  it('plays a timed word from its exact position with the keyboard and stays in reading mode', async () => {
    await component.loadMediaForPlayback();
    fixture.detectChanges();
    const view: HTMLElement = fixture.nativeElement;
    const audio = view.querySelector('audio')!;
    Object.defineProperties(audio, { duration: { value: 12 }, readyState: { value: 4 } });
    const play = jest.spyOn(audio, 'play').mockResolvedValue(undefined);
    const words = view.querySelectorAll<HTMLElement>('.reading-word');
    expect(words).toHaveLength(2);
    expect(view.querySelector('.passage-text')?.textContent?.trim()).toBe('Texto inicial.');
    expect(Array.from(words, word => word.tabIndex)).toEqual([0, -1]);

    words[0].focus();
    words[0].dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect(document.activeElement).toBe(words[1]);
    words[1].dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(audio.currentTime).toBe(0.5);
    expect(play).toHaveBeenCalledTimes(1);
    expect(component.transcriptMode()).toBe('original');
    expect(component.editingTokenIndex()).toBeNull();
  });

  it('lets the reader select text or double-click a word without seeking', () => {
    jest.useFakeTimers();
    const listen = jest.spyOn(component, 'listenAt').mockResolvedValue(undefined);
    const view: HTMLElement = fixture.nativeElement;
    const word = view.querySelectorAll<HTMLElement>('.reading-word')[1];
    const selection = document.getSelection()!;
    try {
      const textNode = word.firstChild!;
      selection.setBaseAndExtent(textNode, 0, textNode, textNode.textContent!.length);
      expect(selection.toString()).toBe('inicial');
      word.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      jest.runOnlyPendingTimers();
      expect(listen).not.toHaveBeenCalled();
      expect(selection.toString()).toBe('inicial');

      selection.removeAllRanges();
      word.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      word.dispatchEvent(new MouseEvent('click', { detail: 2, bubbles: true }));
      jest.runOnlyPendingTimers();
      expect(listen).not.toHaveBeenCalled();

      word.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      jest.runOnlyPendingTimers();
      expect(listen).toHaveBeenCalledWith(0.5);
    } finally {
      selection.removeAllRanges();
      jest.useRealTimers();
    }
  });

  it('replays from zero after ending and resumes from the chosen position after seeking back', async () => {
    await component.loadMediaForPlayback();
    fixture.detectChanges();
    const audio = fixture.nativeElement.querySelector('audio') as HTMLAudioElement;
    Object.defineProperties(audio, { duration: { value: 12 }, readyState: { value: 4 } });
    const play = jest.spyOn(audio, 'play').mockResolvedValue(undefined);
    audio.currentTime = 12;
    audio.dispatchEvent(new Event('ended'));
    fixture.detectChanges();
    const button = fixture.nativeElement.querySelector('.transport-controls button') as HTMLButtonElement;
    expect(button.textContent?.trim()).toBe('Repetir');
    button.click();
    expect(play).toHaveBeenCalledTimes(1);
    expect(audio.currentTime).toBe(0);

    audio.dispatchEvent(new Event('ended'));
    component.scrub(4);
    fixture.detectChanges();
    expect(button.textContent?.trim()).toBe('Reproducir');
    button.click();
    expect(audio.currentTime).toBe(4);
  });

  it('shows one compact transport only away from the player and outside word editing', async () => {
    await component.loadMediaForPlayback();
    fixture.detectChanges();
    component.playing.set(true);
    component.playerOutside.set(true);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.compact-player')).toBeTruthy();
    expect(fixture.nativeElement.querySelectorAll('audio').length).toBe(1);
    component.setTranscriptMode('edited');
    component.startTokenEdit(0);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.compact-player')).toBeNull();
    component.finishWord(false);
    component.playerOutside.set(false);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.compact-player')).toBeNull();
  });

  it('keeps an unconfirmed word on screen when the user cancels navigation', async () => {
    component.setTranscriptMode('edited');
    component.startTokenEdit(0);
    component.editingTokenValue.set('Entrevista');
    const navigation = component.canLeave();
    expect(component.leaveOpen()).toBe(true);
    component.finishLeave(false);
    expect(await navigation).toBe(false);
    expect(component.editingTokenValue()).toBe('Entrevista');
    const nextNavigation = component.canLeave();
    await component.saveAndLeave();
    expect(await nextNavigation).toBe(true);
    expect(component.editedTranscript()).toBe('Entrevista inicial.');
  });

  it('should open edit title modal and update title on server', async () => {
    const editButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.includes('Editar título')) as HTMLButtonElement;

    expect(editButton).toBeTruthy();
    editButton.click();
    fixture.detectChanges();

    const titleInput = fixture.nativeElement.querySelector('#edit-title') as HTMLInputElement;
    expect(titleInput).toBeTruthy();

    titleInput.value = 'Título actualizado';
    titleInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const saveButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar') as HTMLButtonElement;
    saveButton.click();
    await Promise.resolve();
    fixture.detectChanges();

    const pageTitle = fixture.nativeElement.querySelector('h2');
    expect(pageTitle.textContent).toContain('Título actualizado');
    expect(transcriptionsMock.updateJobTitle).toHaveBeenCalledWith('test-job-id', 'Título actualizado');
  });

  it('should switch to editable mode and save edited transcript results', async () => {
    const editableButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Editar') as HTMLButtonElement;

    editableButton.click();
    fixture.detectChanges();

    component.startTokenEdit(1);
    component.editingTokenValue.set('editado');
    component.commitTokenEdit();
    fixture.detectChanges();

    const saveButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar cambios') as HTMLButtonElement;

    saveButton.click();
    await Promise.resolve();
    fixture.detectChanges();

    expect(transcriptionsMock.saveEditedTranscript).toHaveBeenCalledWith('test-job-id', {
      editedTranscript: {
        results: expect.arrayContaining([
          expect.objectContaining({
            alternatives: [expect.objectContaining({ content: 'editado' })],
            edit: expect.objectContaining({ status: 'modified', originalContent: 'inicial' }),
          }),
        ]),
      },
    });
    expect(component.editedTranscript()).toBe('Texto editado.');
    expect(component.saveStatus()).toBe('saved');
  });

  it('adds the entered word only when insertion is confirmed', () => {
    component.setTranscriptMode('edited');
    component.startTokenEdit(0);
    component.openInsertion(0, 'after');
    component.editingTokenValue.set('nuevo');
    expect(component.editedTranscript()).toBe('Texto inicial.');
    component.finishWord(true);
    expect(component.editedTranscript()).toBe('Texto nuevo inicial.');
    expect(component.editedTranscriptResults()[1].edit?.status).toBe('inserted');
  });

  it('keeps the first original token intact when saving a word inserted before it', async () => {
    const original = component.editedTranscriptResults()[0];
    component.setTranscriptMode('edited');
    component.openInsertion(0, 'before');
    const input = fixture.nativeElement.querySelector('.passage-text input') as HTMLInputElement;
    input.value = 'Hoy';
    input.dispatchEvent(new Event('input'));
    await component.listenAt(original.start_time);
    expect(component.editedTranscriptResults()[0]).toEqual(original);
    expect(component.editingTokenValue()).toBe('Hoy');
    await component.saveEditsManually();
    expect(component.editedTranscript()).toBe('Hoy Texto inicial.');
    expect(component.editedTranscriptResults()[1]).toEqual(original);
  });

  it('should hydrate backend edited transcript when available', async () => {
    currentJob = {
      ...mockJob,
      editedTranscript: {
        results: [
          {
            alternatives: [{ content: 'Versión', confidence: 1, language: 'es', speaker: 'S1' }],
            start_time: 0,
            end_time: 0.5,
            type: 'word',
          },
          {
            alternatives: [{ content: 'backend', confidence: 1, language: 'es', speaker: 'S1' }],
            start_time: 0.5,
            end_time: 1,
            type: 'word',
          },
        ],
      },
    };

    const secondFixture = TestBed.createComponent(TranscriptionDetail);
    const secondComponent = secondFixture.componentInstance;
    secondFixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    secondFixture.detectChanges();

    expect(secondComponent.editedTranscript()).toBe('Versión backend');
    expect(secondComponent.saveStatus()).toBe('idle');
  });

  it('saves the word being typed and keeps a newer draft pending when the request finishes', async () => {
    let acknowledge!: () => void;
    transcriptionsMock.saveEditedTranscript.mockImplementationOnce(() => new Promise<void>(resolve => acknowledge = resolve));
    component.setTranscriptMode('edited');
    component.startTokenEdit(0);
    component.editingTokenValue.set('Primera');
    expect(component.saveStatusMessage()).toBe('Corrección sin guardar');
    expect(component.canSaveEdits()).toBe(true);
    const saving = component.saveEditsManually();
    expect(component.editedTranscript()).toBe('Primera inicial.');
    component.startTokenEdit(1);
    component.editingTokenValue.set('segunda');
    acknowledge();
    await saving;
    expect(component.saveStatusMessage()).toBe('Corrección sin guardar');
    expect(component.canSaveEdits()).toBe(true);
  });

  it('should disable manual save when there are no changes', () => {
    const editableButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Editar') as HTMLButtonElement;

    editableButton.click();
    fixture.detectChanges();

    const saveButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar cambios') as HTMLButtonElement;

    expect(saveButton).toBeTruthy();
    expect(saveButton.disabled).toBe(true);

    component.startTokenEdit(0);
    component.editingTokenValue.set('Contenido');
    component.commitTokenEdit();
    fixture.detectChanges();

    const updatedSaveButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar cambios') as HTMLButtonElement;

    expect(updatedSaveButton.disabled).toBe(false);
  });

  function editFirstWord(content: string): void {
    component.startTokenEdit(0);
    component.editingTokenValue.set(content);
    component.commitTokenEdit();
  }

  it('keeps later edits pending after a slow manual save and a job refresh', async () => {
    editorDefaults.autosaveEnabled = false;
    editorDefaults.startInEditableMode = true;
    fixture = TestBed.createComponent(TranscriptionDetail);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    expect(component.transcriptMode()).not.toBe('edited');
    component.setTranscriptMode('edited');
    jest.useFakeTimers();
    try {
      let confirm!: () => void;
      transcriptionsMock.saveEditedTranscript.mockImplementationOnce(() => new Promise<void>(resolve => confirm = resolve));
      editFirstWord('Primero');
      const saving = component.saveEditsManually();
      editFirstWord('Segundo');
      await component.loadJob(mockJob.id);
      confirm();
      await saving;
      jest.advanceTimersByTime(5000);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).toContain('Cambios sin guardar');
      expect(transcriptionsMock.saveEditedTranscript).toHaveBeenCalledTimes(1);
      await component.saveEditsManually();
      expect(component.hasUnsavedChanges()).toBe(false);
      expect(component.editedTranscript()).toBe('Segundo inicial.');
    } finally {
      jest.useRealTimers();
    }
  });

  it('serializes autosaves when the delay expires during a request', async () => {
    const delay = DEFAULT_APP_SETTINGS.editorDefaults.autosaveDebounceMs;
    jest.useFakeTimers();
    try {
      let confirm!: () => void;
      transcriptionsMock.saveEditedTranscript.mockImplementationOnce(() => new Promise<void>(resolve => confirm = resolve));
      editFirstWord('Primero');
      jest.advanceTimersByTime(delay - 1);
      expect(transcriptionsMock.saveEditedTranscript).not.toHaveBeenCalled();
      jest.advanceTimersByTime(1);
      editFirstWord('Segundo');
      jest.advanceTimersByTime(delay);
      expect(transcriptionsMock.saveEditedTranscript).toHaveBeenCalledTimes(1);
      confirm();
      await Promise.resolve();
      await Promise.resolve();
      const savedWords = transcriptionsMock.saveEditedTranscript.mock.calls.map(
        ([, payload]) => payload.editedTranscript.results[0].alternatives[0].content
      );
      expect(savedWords).toEqual(['Primero', 'Segundo']);
      expect(component.hasUnsavedChanges()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it('should autosave edited transcript after debounce delay', async () => {
    jest.useFakeTimers();

    try {
      const editableButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
        .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Editar') as HTMLButtonElement;

      editableButton.click();
      fixture.detectChanges();

      component.startTokenEdit(0);
      component.editingTokenValue.set('Autosave');
      component.commitTokenEdit();
      fixture.detectChanges();

      expect(transcriptionsMock.saveEditedTranscript).not.toHaveBeenCalled();

      jest.advanceTimersByTime(1400);
      await Promise.resolve();
      expect(transcriptionsMock.saveEditedTranscript).not.toHaveBeenCalled();

      jest.advanceTimersByTime(100);
      await Promise.resolve();
      expect(transcriptionsMock.saveEditedTranscript).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  it('shows the acknowledged save time in the command bar', () => {
    jest.useFakeTimers();

    try {
      const frozenNow = new Date('2026-04-24T12:00:00.000Z');
      jest.setSystemTime(frozenNow);

      component.transcriptMode.set('edited');
      component.saveStatus.set('saved');
      component.lastSavedAt.set(Date.now() - 6000);

      fixture.detectChanges();

      expect(fixture.nativeElement.querySelector('.result-commands [role=status]').textContent).toContain('Guardado ' + new Date(Date.now() - 6000).toLocaleTimeString());
    } finally {
      jest.useRealTimers();
    }
  });

  it('should disable save button again after restoring original content', () => {
    const editableButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Editar') as HTMLButtonElement;

    editableButton.click();
    fixture.detectChanges();

    component.startTokenEdit(0);
    component.editingTokenValue.set('Temporal');
    component.commitTokenEdit();
    fixture.detectChanges();

    const saveButtonBeforeRestore = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar cambios') as HTMLButtonElement;
    expect(saveButtonBeforeRestore.disabled).toBe(false);

    const restoreAction = Array.from(fixture.nativeElement.querySelectorAll('.result-commands button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Restaurar original…') as HTMLButtonElement;
    restoreAction.click();
    fixture.detectChanges();
    expect(component.restoreOpen()).toBe(true);
    expect(component.hasCorrections()).toBe(true);
    const restoreButton = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Restaurar original') as HTMLButtonElement;
    restoreButton.click();
    fixture.detectChanges();

    const saveButtonAfterRestore = Array.from(fixture.nativeElement.querySelectorAll('button'))
      .find((btn: HTMLButtonElement) => btn.textContent?.trim() === 'Guardar cambios') as HTMLButtonElement;
    expect(saveButtonAfterRestore.disabled).toBe(true);
  });

  it('should render summary and translated content from transcript metadata', async () => {
    currentJob = {
      ...mockJob,
      metadata: {
        ...mockJob.metadata,
        summary: { content: 'Resumen breve generado por Speechmatics.' },
        translations: {
          en: [{ content: 'Generated translated text in English.' }],
        },
      },
    };

    const secondFixture = TestBed.createComponent(TranscriptionDetail);
    secondFixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    secondFixture.detectChanges();

    expect(secondFixture.nativeElement.textContent).toContain('Resumen breve generado por Speechmatics.');
    expect(secondFixture.nativeElement.textContent).toContain('Generated translated text in English.');
    const detail = secondFixture.componentInstance;
    detail.setTranscriptMode('edited');
    detail.playbackTime.set(12);
    detail.showSection('Resumen');
    expect(secondFixture.nativeElement.querySelector('.transcript-body').hidden).toBe(true);
    expect(detail.resultExport().text).toBe('Resumen breve generado por Speechmatics.');
    expect(detail.activeSection()).toBe('Resumen');
    detail.showSection('Traducciones');
    expect(detail.translationLanguage()).toBe('en');
    expect(detail.resultExport().text).toBe('Generated translated text in English.');
    detail.showSection('Transcripción');
    expect(detail.playbackTime()).toBe(12);
    expect(detail.transcriptMode()).toBe('edited');
    expect(secondFixture.nativeElement.querySelector('.transcript-body').hidden).toBe(false);

    detail.startTokenEdit(0);
    detail.editingTokenValue.set('Corrección');
    detail.showSection('Traducciones');
    const commands = secondFixture.nativeElement.querySelector('.result-commands') as HTMLElement;
    expect(commands.querySelector('[role=status]')?.textContent).toMatch(/Transcripción ·\s*Corrección sin guardar/);
    expect(commands.textContent).toContain('Descargar .txt');
    detail.setTranscriptMode('corrected');
    detail.showSection('Transcripción');
    expect(commands.textContent).toContain('Cambios sin guardar');
    expect(commands.textContent).not.toContain('Editar');
    await detail.saveEditsManually();
    secondFixture.detectChanges();
    expect(commands.textContent).toContain('Editar');
  });

  it('should render feature warning messages when translation or summary fail', async () => {
    currentJob = {
      ...mockJob,
      metadata: {
        metadata: {
          translation_errors: [{ type: 'unsupported_translation_pair', message: 'Par de traducción no soportado.' }],
          summarization_errors: [{ type: 'unsupported_language', message: 'Resumen no soportado para este idioma.' }],
        },
      },
    };

    const secondFixture = TestBed.createComponent(TranscriptionDetail);
    secondFixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    secondFixture.detectChanges();

    expect(secondFixture.nativeElement.textContent).toContain('Par de traducción no soportado.');
    expect(secondFixture.nativeElement.textContent).toContain('Resumen no soportado para este idioma.');
  });

  it('should render top-level feature warning messages from transcript metadata', async () => {
    currentJob = {
      ...mockJob,
      metadata: {
        translation_errors: [{ type: 'translation_failed', message: 'La traducción falló.' }],
        summarization_errors: [{ type: 'summarization_failed', message: 'El resumen falló.' }],
      },
    };

    const secondFixture = TestBed.createComponent(TranscriptionDetail);
    secondFixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    secondFixture.detectChanges();

    expect(secondFixture.nativeElement.textContent).toContain('La traducción falló.');
    expect(secondFixture.nativeElement.textContent).toContain('El resumen falló.');
  });

  it('should refresh once for a matching realtime event', async () => {
    expect(transcriptionsMock.getJobById).toHaveBeenCalledTimes(1);

    lastEventSignal.set({
      type: 'completed',
      jobId: mockJob.id,
      transcriptionId: mockJob.referenceId,
      title: mockJob.title,
    });
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    expect(transcriptionsMock.getJobById).toHaveBeenCalledTimes(2);
  });

  it('should refresh for repeated updated events on the same job', async () => {
    expect(transcriptionsMock.getJobById).toHaveBeenCalledTimes(1);

    lastEventSignal.set({
      type: 'updated',
      jobId: mockJob.id,
      statusId: 2,
    });
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    lastEventSignal.set({
      type: 'updated',
      jobId: mockJob.id,
      statusId: 3,
    });
    fixture.detectChanges();
    await Promise.resolve();
    await Promise.resolve();

    expect(transcriptionsMock.getJobById).toHaveBeenCalledTimes(3);
  });
});


