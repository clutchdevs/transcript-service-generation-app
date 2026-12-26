import { Component, inject, signal, computed, effect, untracked, OnInit, OnDestroy, ViewChild, ElementRef, ChangeDetectorRef } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router } from '@angular/router';
import { Subject, takeUntil } from 'rxjs';
import { Button } from '../../../../shared/components/ui/button/button';
import { Modal } from '../../../../shared/components/ui/modal/modal';
import { ToastService } from '../../../../core/services/toast/toast';
import { AppSettingsService, DEFAULT_APP_SETTINGS } from '../../../../core/services/app-settings/app-settings';
import { Transcriptions as TranscriptionsService } from '../../../../core/services/transcriptions/transcriptions';
import { liveInfo, MediaUrlResponse, PreviewPosition, TranscriptionJob } from '../../../../core/services/transcriptions/transcriptions.types';
import { TranscriptResponse, TranscriptTranslationSegment, TranscriptFeatureError, TranscriptResult } from '../../../../core/services/transcriptions/transcriptions.types';
import { NavigationService } from '../../../../core/services/navigation/navigation';
import { TranscriptionEventsCoordinatorService } from '../../../../core/services/transcription-events/transcription-events-coordinator';
import {
  cloneTranscriptResults,
  composeTranscriptFromResults,
  EditableTranscriptResult,
  getResultContent,
  insertResultAtWord,
  isDeletedResult,
  restoreResult,
  serializeTranscriptResults,
  softDeleteResult,
  updateResultContent,
} from '../../../../core/integrations/speechmatics/transcript-editor';

type ResultSection = 'Transcripción' | 'Resumen' | 'Traducciones';
type PassageWord = { index: number; text: string; space: boolean; deleted: boolean; seekTime: number | null };
type Passage = { speaker?: string; start: number; words: PassageWord[]; firstTimedWord: number | null };

@Component({
  selector: 'app-transcription-detail',
  standalone: true,
  imports: [CommonModule, Button, Modal],
  templateUrl: './transcription-detail.html',
  host: { '(window:beforeunload)': 'beforeUnload($event)' },
  styleUrl: './transcription-detail.scss'
})
export class TranscriptionDetail implements OnInit, OnDestroy {
  private readonly appSettings = inject(AppSettingsService);
  private editorSession = 0;
  private loadVersion = 0;

  private get autosaveEnabled(): boolean {
    return this.appSettings.load().editorDefaults.autosaveEnabled;
  }

  private route = inject(ActivatedRoute);
  private transcriptionsService = inject(TranscriptionsService);
  private navigation = inject(NavigationService);
  private toast = inject(ToastService);
  private transcriptionEvents = inject(TranscriptionEventsCoordinatorService);
  private destroy$ = new Subject<void>();
  private autosaveTimeout: ReturnType<typeof setTimeout> | null = null;
  private lastHandledRealtimeEventKey: string | null = null;
  private view = inject(ChangeDetectorRef);
  private host: ElementRef<HTMLElement> = inject(ElementRef);
  private pendingSeek: number | null = null;
  private wordSeekTimeout: ReturnType<typeof setTimeout> | undefined;
  private incomingPreview = inject(Router).currentNavigation()?.extras.info as PreviewPosition | undefined;
  private resumeOnReady = false;
  private leaveDecision?: (leave: boolean) => void;
  readonly leaveOpen = signal(false);
  readonly restoreOpen = signal(false);
  readonly videoFolded = signal(false);
  readonly playing = signal(false);
  readonly duration = signal(0);
  readonly speed = signal(1);
  readonly focusWord = signal(0);
  private mediaErrorRetried = false;

  @ViewChild('detailMedia') private detailMedia?: ElementRef<HTMLMediaElement>;

  // Signals para el estado
  readonly job = signal<TranscriptionJob | null>(null);
  readonly transcript = signal<string>('');
  readonly editedTranscript = signal<string>('');
  readonly originalTranscriptResults = signal<TranscriptResult[]>([]);
  readonly editedTranscriptResults = signal<EditableTranscriptResult[]>([]);
  readonly savedEditedTranscriptSnapshot = signal('');
  readonly editingTokenIndex = signal<number | null>(null);
  readonly editingTokenValue = signal('');
  readonly showDeletedTokens = signal(false);
  readonly transcriptMode = signal<'original' | 'corrected' | 'edited'>('original');
  readonly transcriptVersions = [
    { mode: 'original', label: 'Original' },
    { mode: 'corrected', label: 'Corregida' },
  ] as const;
  readonly saveStatus = signal<'idle' | 'saving' | 'saved' | 'error'>('idle');
  readonly lastSavedAt = signal<number | null>(null);
  readonly isLoading = signal(false);
  readonly isLoadingTranscript = signal(false);
  readonly error = signal<string | null>(null);
  readonly summaryContent = signal('');
  readonly translationsMap = signal<Record<string, TranscriptTranslationSegment[]>>({});
  readonly translationErrors = signal<TranscriptFeatureError[]>([]);
  readonly summarizationErrors = signal<TranscriptFeatureError[]>([]);
  readonly activeMedia = signal<MediaUrlResponse | null>(null);
  readonly isLoadingMedia = signal(false);
  readonly isMediaUnavailable = signal(false);
  readonly liveSession = computed(() => liveInfo(this.job()));
  readonly playbackTime = signal(0);
  readonly atEnd = computed(() => this.duration() > 0 && this.playbackTime() >= this.duration());

  readonly showCancelModal = signal(false);
  readonly showDeleteModal = signal(false);
  readonly showEditTitleModal = signal(false);
  readonly editTitleValue = signal('');

  // Computed signals
  readonly hasTranscript = computed(() => !!this.transcript() && this.transcript().length > 0);
  readonly activeTranscript = computed(() => this.transcriptMode() !== 'original' ? this.editedTranscript() : this.transcript());
  readonly transcriptVersionLabel = computed(() => this.transcriptMode() === 'original' || !this.hasCorrections()
    ? 'Transcripción original' : 'Transcripción corregida');
  readonly hasSummary = computed(() => this.summaryContent().trim().length > 0);
  readonly translationLanguageCodes = computed(() => Object.keys(this.translationsMap()));
  readonly hasTranslations = computed(() => this.translationLanguageCodes().length > 0);
  readonly languageChoice = signal('');
  readonly translationLanguage = computed(() => this.translationLanguageCodes().includes(this.languageChoice())
    ? this.languageChoice() : this.translationLanguageCodes()[0] ?? '');
  readonly resultSections = computed(() => {
    const sections: ResultSection[] = ['Transcripción'];
    if (this.hasSummary() || this.summarizationErrors().length) sections.push('Resumen');
    if (this.hasTranslations() || this.translationErrors().length) sections.push('Traducciones');
    return sections;
  });
  private readonly sectionChoice = signal<ResultSection>('Transcripción');
  readonly activeSection = computed(() => this.resultSections().includes(this.sectionChoice())
    ? this.sectionChoice() : 'Transcripción');
  readonly editingDocument = computed(() => this.activeSection() === 'Transcripción' && this.transcriptMode() === 'edited');
  readonly resultExport = computed(() => {
    switch (this.activeSection()) {
      case 'Resumen':
        return { label: 'Resumen', text: this.summaryContent(), suffix: '-resumen' };
      case 'Traducciones': {
        const code = this.translationLanguage();
        const segments = this.translationsMap()[code] ?? [];
        return {
          label: code ? 'Traducción · ' + this.getLanguageName(code) : 'Traducciones',
          text: segments.map(segment => segment.content).filter(content => content?.trim()).join('\n\n'),
          suffix: '-traduccion-' + code,
        };
      }
      case 'Transcripción':
        return { label: this.transcriptVersionLabel(), text: this.activeTranscript(), suffix: '' };
    }
  });
  private readonly readingPositions = new Map<ResultSection, number>();
  @ViewChild('resultNav') private resultNav?: ElementRef<HTMLElement>;
  readonly playbackTranscriptResults = computed(() => this.transcriptMode() !== 'original'
    ? this.editedTranscriptResults()
    : this.originalTranscriptResults());
  readonly hasCorrections = computed(() => this.editedTranscriptResults().some(r => r.edit) ||
    this.editedTranscript() !== this.transcript() && !!this.job()?.editedTranscript);
  readonly hasDeletedWords = computed(() => this.editedTranscriptResults().some(isDeletedResult));
  readonly paragraphs = computed(() => {
    const paragraphs: Passage[] = [];
    let previous: TranscriptResult | undefined;
    this.playbackTranscriptResults().forEach((result, index) => {
      const deleted = isDeletedResult(result);
      if (deleted && !(this.transcriptMode() === 'edited' && this.showDeletedTokens())) return;
      let paragraph = paragraphs.at(-1);
      const label = result.alternatives?.[0]?.speaker;
      const speaker = label === 'UU' ? undefined : label;
      if (!paragraph || (result.type !== 'punctuation' && (
        (speaker && speaker !== paragraph.speaker) || result.start_time - (previous?.end_time ?? 0) >= 2 ||
        (paragraph.words.length >= 55 && previous?.type === 'punctuation') || paragraph.words.length >= 100))) {
        paragraph = { speaker, start: result.start_time, words: [], firstTimedWord: null };
        paragraphs.push(paragraph);
      }
      const space = paragraph.words.length > 0 && result.attaches_to !== 'previous' && result.attaches_to !== 'both'
        && previous?.attaches_to !== 'next' && previous?.attaches_to !== 'both';
      const seekTime = result.type !== 'punctuation' && !result.untimed && !deleted && (result as EditableTranscriptResult).edit?.status !== 'inserted' &&
        Number.isFinite(result.start_time) && result.start_time >= 0 ? result.start_time : null;
      paragraph.words.push({ index, text: getResultContent(result), space, deleted, seekTime });
      if (seekTime !== null) paragraph.firstTimedWord ??= index;
      previous = result;
    });
    return paragraphs;
  });
  readonly hasTimedWords = computed(() => this.paragraphs().some(paragraph => paragraph.firstTimedWord !== null));
  readonly activePlaybackTokenIndex = computed(() => {
    const currentTime = this.playbackTime();
    if (!this.activeMedia() || this.atEnd()) {
      return null;
    }

    return this.playbackTranscriptResults().findIndex((result) => {
      const editableResult = result as EditableTranscriptResult;
      if (editableResult.edit?.status === 'deleted' && !this.showDeletedTokens()) {
        return false;
      }

      return result.type !== 'punctuation' && !result.untimed
        && result.start_time <= currentTime
        && result.end_time >= currentTime;
    });
  });
  readonly hasUnsavedChanges = computed(() => serializeTranscriptResults(this.editedTranscriptResults()) !== this.savedEditedTranscriptSnapshot());
  readonly playbackAnchor = computed(() => {
    const active = this.activePlaybackTokenIndex();
    if (active !== null && active >= 0) return active;
    const results = this.playbackTranscriptResults();
    let anchor = -1;
    for (let index = 0; index < results.length; index++) {
      const word = results[index];
      if (word.type === 'punctuation' || word.untimed || isDeletedResult(word)) continue;
      if (word.start_time > this.playbackTime()) return anchor < 0 ? index : anchor;
      anchor = index;
    }
    return anchor;
  });
  readonly hasWordDraft = computed(() => {
    const index = this.editingTokenIndex();
    if (this.insertionSide()) return !!this.editingTokenValue().trim();
    return index !== null && this.editingTokenValue().trim() !== getResultContent(this.editedTranscriptResults()[index]);
  });
  readonly canSaveEdits = computed(() => this.saveStatus() !== 'saving' &&
    (this.hasWordDraft() ? !!this.editingTokenValue().trim() : this.hasUnsavedChanges()));
  readonly showSaveControls = computed(() => this.hasWordDraft() || this.hasUnsavedChanges() ||
    this.saveStatus() === 'saving' || this.saveStatus() === 'error');
  readonly saveStatusMessage = computed(() => {
    if (this.hasWordDraft() && this.saveStatus() !== 'error') {
      return this.editingTokenValue().trim() ? 'Corrección sin guardar' : 'Escribí una palabra o elegí Eliminar';
    }
    switch (this.saveStatus()) {
      case 'saving':
        return 'Guardando...';
      case 'saved':
        if (this.lastSavedAt()) {
          return `Guardado ${new Date(this.lastSavedAt() as number).toLocaleTimeString()}`;
        }
        return 'Guardado';
      case 'error':
        return 'No se pudo guardar';
      default:
        return '';
    }
  });
  readonly saveStatusBadgeClasses = computed(() => {
    const base = 'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium';

    if (this.saveStatus() === 'saving') {
      return `${base} bg-amber-100 text-amber-800`;
    }

    if (this.saveStatus() === 'saved' && !this.hasWordDraft()) {
      return `${base} bg-green-100 text-green-800`;
    }

    if (this.saveStatus() === 'error') {
      return `${base} bg-red-100 text-red-800`;
    }

    if (this.hasUnsavedChanges() || this.hasWordDraft()) {
      return `${base} bg-amber-100 text-amber-800`;
    }

    return `${base} bg-gray-100 text-gray-700`;
  });
  readonly isCompleted = computed(() => this.job()?.statusId === 3);
  readonly isPending = computed(() => this.job()?.statusId === 2);
  readonly hasError = computed(() => this.job()?.statusId === 4);
  readonly isCanceled = computed(() => this.job()?.statusId === 5);

  constructor() {
    effect(() => {
      const event = this.transcriptionEvents.lastEvent();
      const currentJob = untracked(() => this.job());
      if (!event || !currentJob) {
        return;
      }

      const eventKey = `${event.type}:${event.jobId}:${event.transcriptionId ?? ''}`;
      if (event.type !== 'updated' && this.lastHandledRealtimeEventKey === eventKey) {
        return;
      }

      const matchesCurrentJob = event.jobId === currentJob.id || event.transcriptionId === currentJob.referenceId;
      if (!matchesCurrentJob) {
        return;
      }

      if (event.type !== 'updated') {
        this.lastHandledRealtimeEventKey = eventKey;
      }

      if (event.type === 'deleted') {
        this.toast.info('Esta transcripción fue eliminada.');
        this.goBack();
        return;
      }

      if (event.type === 'completed') {
        void this.loadJob(currentJob.id);
        return;
      }

      void this.loadJob(currentJob.id);
    });
  }

  ngOnInit(): void {
    // Obtener el ID de la ruta
    this.route.params
      .pipe(takeUntil(this.destroy$))
      .subscribe(async params => {
        const jobId = params['id'];
        if (jobId) {
          const preview = this.incomingPreview;
          this.incomingPreview = undefined;
          await this.loadJob(jobId);
          if (preview && preview.jobId === jobId && this.job()?.id === jobId && this.isCompleted()) {
            this.pendingSeek = preview.seconds;
            this.playbackTime.set(preview.seconds);
            this.resumeOnReady = preview.playing;
            this.speed.set(preview.rate);
            await this.loadMediaForPlayback();
          }
        } else {
          this.error.set('ID de transcripción no válido');
        }
      });
  }

  readonly playerOutside = signal(false);
  private playerObserver?: IntersectionObserver;
  private observedPlayer?: HTMLElement;

  @ViewChild('transport') set transport(element: ElementRef<HTMLElement> | undefined) {
    if (element?.nativeElement === this.observedPlayer) return;
    this.observedPlayer = element?.nativeElement;
    this.playerObserver?.disconnect();
    this.playerOutside.set(false);
    if (!element || typeof IntersectionObserver === 'undefined') return;
    this.playerObserver = new IntersectionObserver(([entry]) => {
      this.playerOutside.set(!entry.isIntersecting && entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0));
    }, { root: this.detailScroll.nativeElement });
    this.playerObserver.observe(element.nativeElement);
  }

  ngOnDestroy(): void {
    this.playerObserver?.disconnect();
    this.editorSession++;
    this.loadVersion++;
    this.clearAutosaveTimeout();
    clearTimeout(this.wordSeekTimeout);
    this.destroy$.next();
    this.destroy$.complete();
  }

  async loadJob(jobId: string): Promise<void> {
    const version = ++this.loadVersion;
    const sameJob = this.job()?.id === jobId;
    const hadTranscript = sameJob && this.hasTranscript();
    const editsBeforeLoad = this.editedTranscriptResults();
    const wasEditing = this.hasUnsavedChanges() || this.saveStatus() === 'saving';
    if (!sameJob) {
      this.editorSession++;
      this.job.set(null);
      this.resetTranscriptState();
    }
    this.isLoading.set(!sameJob);
    this.error.set(null);

    try {
      const foundJob = await this.transcriptionsService.getJobById(jobId);
      if (version !== this.loadVersion) return;
      this.job.set(foundJob);
      if (liveInfo(foundJob)?.hasAudio === false) this.isMediaUnavailable.set(true);
      if (hadTranscript && (wasEditing || editsBeforeLoad !== this.editedTranscriptResults() || this.editingTokenIndex() !== null)) {
        this.hydrateInsightsFromMetadata(foundJob.metadata);
      } else {
        await this.loadTranscriptIfNeeded(foundJob, version, !hadTranscript);
      }
    } catch (error) {
      if (version !== this.loadVersion) return;
      console.error('Error loading job:', error);
      this.error.set('Error al cargar la transcripción');
    } finally {
      if (version === this.loadVersion) {
        this.isLoading.set(false);
        this.isLoadingTranscript.set(false);
      }
    }
  }

  setTranscriptMode(mode: 'original' | 'corrected' | 'edited'): void {
    clearTimeout(this.wordSeekTimeout);
    this.commitTokenEdit();
    this.transcriptMode.set(mode);
  }

  hasPendingWork(): boolean {
    return !!this.job() && (this.hasUnsavedChanges() || this.hasWordDraft() || this.saveStatus() === 'saving');
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasPendingWork()) event.preventDefault();
  }

  canLeave(): boolean | Promise<boolean> {
    if (!this.hasPendingWork()) return true;
    this.leaveDecision?.(false);
    this.leaveOpen.set(true);
    return new Promise(resolve => this.leaveDecision = resolve);
  }

  finishLeave(leave: boolean): void {
    this.leaveOpen.set(false);
    this.leaveDecision?.(leave);
    this.leaveDecision = undefined;
  }

  async saveAndLeave(): Promise<void> {
    await this.saveEditsManually();
    if (!this.hasPendingWork()) this.finishLeave(true);
  }

  async saveEditsManually(): Promise<void> {
    if (!this.canSaveEdits()) return;
    if (this.hasWordDraft()) this.commitTokenEdit();
    if (!this.hasUnsavedChanges()) return;
    this.clearAutosaveTimeout();
    const session = this.editorSession;
    const saved = await this.persistEditedTranscript();
    if (session !== this.editorSession) return;
    if (!saved) {
      this.toast.error('No se pudieron guardar los cambios.');
    } else if (!this.hasPendingWork()) {
      this.toast.success('Cambios guardados.');
    }
  }

  restoreEditedFromOriginal(): void {
    this.restoreOpen.set(false);
    this.cancelTokenEdit();
    this.setEditedTranscriptResults(cloneTranscriptResults(this.originalTranscriptResults()));
    this.markEditedTranscriptDirty();
    this.toast.info('Se restauró el texto original en la versión editable.');
  }

  startTokenEdit(index: number): void {
    const result = this.editedTranscriptResults()[index];
    if (!result) {
      return;
    }

    const selected = this.editingTokenIndex();
    if (selected !== null && this.insertionSide() && this.editingTokenValue().trim()) {
      const position = selected + (this.insertionSide() === 'after' ? 1 : 0);
      if (position <= index) index++;
    }
    this.commitTokenEdit();
    this.detailMedia?.nativeElement.pause();
    this.resumeOnReady = false;
    this.focusWord.set(index);
    this.editingTokenIndex.set(index);
    this.editingTokenValue.set(getResultContent(result));
    this.view.detectChanges();
    const input = this.host.nativeElement.querySelector<HTMLInputElement>('.word-input');
    input?.focus();
    input?.select();
  }

  onTokenEditInput(event: Event): void {
    this.editingTokenValue.set((event.target as HTMLInputElement).value);
  }

  commitTokenEdit(): void {
    const index = this.editingTokenIndex();
    const nextContent = this.editingTokenValue().trim();

    const side = this.insertionSide();
    if (index === null || !nextContent || (!side && nextContent === getResultContent(this.editedTranscriptResults()[index]))) {
      this.cancelTokenEdit();
      return;
    }

    const results = this.editedTranscriptResults();
    this.setEditedTranscriptResults(side ? insertResultAtWord(results, index, nextContent, side) : updateResultContent(results, index, nextContent));
    if (side) this.focusWord.set(index + (side === 'after' ? 1 : 0));
    this.cancelTokenEdit();
    this.markEditedTranscriptDirty();
  }

  cancelTokenEdit(): void {
    this.insertionSide.set(null);
    this.editingTokenIndex.set(null);
    this.editingTokenValue.set('');
  }

  finishWord(confirm: boolean): void {
    if (confirm && !this.editingTokenValue().trim()) return;
    if (confirm) this.commitTokenEdit();
    else this.cancelTokenEdit();
    this.view.detectChanges();
    this.host.nativeElement.querySelector<HTMLElement>(`[data-word="${this.focusWord()}"]`)?.focus({ preventScroll: true });
  }

  readonly insertionSide = signal<'before' | 'after' | null>(null);

  openInsertion(index: number, side: 'before' | 'after'): void {
    this.commitTokenEdit();
    this.startTokenEdit(index);
    this.insertionSide.set(side);
    this.editingTokenValue.set('');
    this.view.detectChanges();
    this.host.nativeElement.querySelector<HTMLInputElement>('.word-input')?.focus();
  }

  deleteToken(index: number): void {
    this.setEditedTranscriptResults(softDeleteResult(this.editedTranscriptResults(), index));
    this.markEditedTranscriptDirty();
  }

  restoreToken(index: number): void {
    this.setEditedTranscriptResults(restoreResult(this.editedTranscriptResults(), index));
    this.markEditedTranscriptDirty();
  }

  toggleDeletedTokens(): void {
    this.showDeletedTokens.update((value) => !value);
  }

  async loadMediaForPlayback(): Promise<void> {
    const currentJob = this.job();
    if (!currentJob || this.isLoadingMedia() || this.liveSession()?.hasAudio === false) {
      return;
    }

    this.isLoadingMedia.set(true);
    await this.loadMediaUrl(false);
    if (this.job()?.id === currentJob.id) this.isLoadingMedia.set(false);
  }

  async onMediaElementError(): Promise<void> {
    if (this.mediaErrorRetried) {
      this.activeMedia.set(null);
      this.playing.set(false);
      this.duration.set(0);
      this.toast.error('No pudimos reproducir este archivo. Podés volver a intentarlo.');
      return;
    }

    this.pendingSeek = this.pendingSeek ?? this.playbackTime();
    this.resumeOnReady ||= this.playing();
    await this.loadMediaUrl(true);
  }

  onMediaTimeUpdate(event: Event): void {
    this.playbackTime.set((event.target as HTMLMediaElement).currentTime);
  }

  onPlaybackEnded(media: HTMLMediaElement): void {
    this.playing.set(false);
    this.updateDuration(media);
    this.playbackTime.set(this.duration() || media.currentTime);
  }

  moveWord(direction: number): void {
    let next = this.focusWord() + direction;
    const words = this.editedTranscriptResults();
    while (words[next] && isDeletedResult(words[next]) && !this.showDeletedTokens()) next += direction;
    if (words[next]) this.startTokenEdit(next);
  }

  clock(seconds: number): string {
    const time = Math.max(0, Math.floor(seconds || 0));
    const minutes = Math.floor(time / 60);
    const prefix = minutes >= 60 ? Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') : minutes;
    return prefix + ':' + String(time % 60).padStart(2, '0');
  }

  async listenAt(seconds: number): Promise<void> {
    if (!Number.isFinite(seconds) || this.isMediaUnavailable()) return;
    this.pendingSeek = Math.max(0, seconds);
    this.resumeOnReady = true;
    const media = this.detailMedia?.nativeElement;
    if (media && media.readyState >= 1) this.mediaReady(media);
    else if (!this.activeMedia()) await this.loadMediaForPlayback();
  }

  onReadingWordClick(event: MouseEvent, seconds: number): void {
    clearTimeout(this.wordSeekTimeout);
    if (event.detail > 1 || event.shiftKey || event.ctrlKey || event.metaKey || event.altKey) return;
    const word = event.currentTarget as HTMLElement;
    if (word.ownerDocument.getSelection()?.isCollapsed === false) return;
    const playWord = () => {
      if (!word.isConnected || word.ownerDocument.getSelection()?.isCollapsed === false) return;
      void this.listenAt(seconds);
    };
    if (event.detail === 0 || ('pointerType' in event && event.pointerType !== 'mouse')) {
      playWord();
    } else {
      // Give a double click time to select the word without starting playback.
      this.wordSeekTimeout = setTimeout(playWord, 300);
    }
  }

  onReadingWordKeydown(event: KeyboardEvent, seconds: number): void {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      clearTimeout(this.wordSeekTimeout);
      if (!event.repeat) void this.listenAt(seconds);
      return;
    }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const current = event.currentTarget as HTMLElement;
    const words = Array.from(current.parentElement?.querySelectorAll<HTMLElement>('.reading-word') ?? []);
    const next = words[words.indexOf(current) + (event.key === 'ArrowRight' ? 1 : -1)];
    next?.focus();
  }

  mediaReady(media: HTMLMediaElement): void {
    this.updateDuration(media);
    media.playbackRate = this.speed();
    if (this.pendingSeek !== null) {
      media.currentTime = this.pendingSeek;
      this.playbackTime.set(media.currentTime);
      this.pendingSeek = null;
    }
    if (this.resumeOnReady) {
      this.resumeOnReady = false;
      void media.play().catch(() => this.playing.set(false));
    }
  }

  togglePlay(): void {
    if (this.playing()) this.detailMedia?.nativeElement.pause();
    else void this.listenAt(this.atEnd() || this.detailMedia?.nativeElement.ended ? 0 : this.playbackTime());
  }

  scrub(seconds: number): void {
    const media = this.detailMedia?.nativeElement;
    if (media && media.readyState >= 1) {
      media.currentTime = Math.max(0, seconds);
      this.playbackTime.set(media.currentTime);
    }
  }

  setSpeed(value: string): void {
    this.speed.set(Number(value));
    if (this.detailMedia) this.detailMedia.nativeElement.playbackRate = this.speed();
  }

  showSection(section: ResultSection): void {
    if (this.activeSection() === section) return;
    clearTimeout(this.wordSeekTimeout);
    const container = this.detailScroll.nativeElement;
    const nav = this.resultNav?.nativeElement;
    const position = container.scrollTop;
    this.readingPositions.set(this.activeSection(), position);
    this.sectionChoice.set(section);
    this.view.detectChanges();
    if (nav) {
      const panel = nav.parentElement?.querySelector<HTMLElement>('.result-header + .reader');
      const panelTop = panel ? container.scrollTop + panel.getBoundingClientRect().top -
        container.getBoundingClientRect().top - nav.offsetHeight : 0;
      container.scrollTop = this.readingPositions.get(section) ?? Math.min(position, Math.max(0, panelTop));
    }
  }

  @ViewChild('detailScroll', { static: true }) private detailScroll!: ElementRef<HTMLElement>;

  returnToAudio(): void {
    this.showSection('Transcripción');
    this.host.nativeElement.querySelector(`[data-word="${this.playbackAnchor()}"]`)?.scrollIntoView({ block: 'center' });
  }

  goBack(): void {
    this.navigation.navigate('/dashboard/transcriptions');
  }

  formatFileSize(bytes: string | number): string {
    return this.transcriptionsService.formatFileSize(bytes);
  }

  updateDuration(media: HTMLMediaElement): void {
    const job = this.job();
    if (!job || !Number.isFinite(media.duration) || media.duration <= 0) return;
    this.duration.set(media.duration);
    this.transcriptionsService.recordMediaDuration(job.id, media.duration);
  }

  formatDuration(job: TranscriptionJob): string {
    return this.transcriptionsService.formatDuration(job.durationSeconds, job.id);
  }

  getStatusName(statusId: number): string {
    return this.transcriptionsService.getStatusName(statusId);
  }

  getLanguageName(languageCode: string): string {
    return this.transcriptionsService.getLanguageName(languageCode);
  }

  async copyResult(): Promise<void> {
    const { label, text } = this.resultExport();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      this.toast.success(label === 'Resumen' ? 'Resumen copiado.' : `${label} copiada.`);
    } catch {
      this.toast.error('No pudimos copiar el texto. Intentá de nuevo.');
    }
  }

  downloadResult(): void {
    const { text, suffix } = this.resultExport();
    const job = this.job();
    if (text && job) {
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${job.title || job.originalFilename || 'transcripcion'}${suffix}.txt`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
      this.toast.success('Descarga iniciada correctamente.');
      return;
    }

    this.toast.info('Aún no hay texto disponible para descargar.');
  }

  /**
   * Refresh job status and reload data
   */
  async refreshJob(): Promise<void> {
    const job = this.job();
    if (job) {
      await this.loadJob(job.id);
      if (this.error()) {
        this.toast.error('No pudimos actualizar el estado.');
      } else {
        this.toast.success('Estado actualizado correctamente.');
      }
    }
  }

  private async loadTranscriptIfNeeded(job: TranscriptionJob, version: number, applyInitialMode: boolean): Promise<void> {
    let transcriptText = '';

    if (this.hydrateTranscriptFromJob(job)) {
      transcriptText = this.transcript();
    } else if (job.statusId === 3 && job.referenceId) {
      this.isLoadingTranscript.set(true);
      try {
        const data = await this.transcriptionsService.getJobTranscriptData(job.referenceId);
        if (version !== this.loadVersion) return;
        this.applyTranscriptResponse(data);
      } catch (error) {
        if (version !== this.loadVersion) return;
        console.error('Error loading transcript:', error);
        this.error.set('Error al cargar el texto de la transcripción');
      }
      transcriptText = this.transcript();
    } else {
      this.transcript.set('');
    }

    this.initializeEditableTranscript(job, transcriptText);
    if (applyInitialMode && transcriptText) {
      this.transcriptMode.set(this.hasCorrections() ? 'corrected' : 'original');
    }
  }

  private hydrateTranscriptFromJob(job: TranscriptionJob): boolean {
    this.hydrateInsightsFromMetadata(job.metadata);

    const metadataTranscript = this.extractTranscriptFromMetadata(job.metadata);
    if (metadataTranscript) {
      this.transcript.set(metadataTranscript);
      return true;
    }

    if (typeof job.transcriptionText === 'string' && job.transcriptionText.trim().length > 0) {
      this.transcript.set(job.transcriptionText);
      return true;
    }

    return false;
  }

  private hydrateInsightsFromMetadata(metadata: Record<string, unknown> | null): void {
    if (!metadata || typeof metadata !== 'object') {
      return;
    }

    const rawSummary = metadata['summary'] as { content?: string } | undefined;
    this.summaryContent.set(typeof rawSummary?.content === 'string' ? rawSummary.content.trim() : '');

    const rawTranslations = metadata['translations'];
    if (rawTranslations && typeof rawTranslations === 'object') {
      this.translationsMap.set(rawTranslations as Record<string, TranscriptTranslationSegment[]>);
    }

    const rawMetadata = metadata['metadata'] as Record<string, unknown> | undefined;
    const translationErrors = this.extractFeatureErrors(metadata, rawMetadata, 'translation_errors');
    const summarizationErrors = this.extractFeatureErrors(metadata, rawMetadata, 'summarization_errors');

    this.translationErrors.set(translationErrors);
    this.summarizationErrors.set(summarizationErrors);
  }

  private extractFeatureErrors(
    metadata: Record<string, unknown>,
    nestedMetadata: Record<string, unknown> | undefined,
    key: 'translation_errors' | 'summarization_errors',
  ): TranscriptFeatureError[] {
    if (Array.isArray(metadata[key])) {
      return metadata[key] as TranscriptFeatureError[];
    }

    if (Array.isArray(nestedMetadata?.[key])) {
      return nestedMetadata[key] as TranscriptFeatureError[];
    }

    return [];
  }

  private extractTranscriptFromMetadata(metadata: Record<string, unknown> | null): string {
    if (!metadata || typeof metadata !== 'object') {
      return '';
    }

    const rawResults = metadata['results'];
    if (!Array.isArray(rawResults)) {
      return '';
    }

    const results = rawResults as TranscriptResult[];
    this.originalTranscriptResults.set(cloneTranscriptResults(results));
    return composeTranscriptFromResults(results);
  }

  private applyTranscriptResponse(transcriptData: TranscriptResponse): void {
    const results = transcriptData.results ?? [];
    const transcriptText = composeTranscriptFromResults(results);
    this.originalTranscriptResults.set(cloneTranscriptResults(results));
    this.transcript.set(transcriptText);
    this.summaryContent.set(transcriptData.summary?.content?.trim() ?? '');
    this.translationsMap.set(transcriptData.translations ?? {});
    this.translationErrors.set(transcriptData.metadata?.translation_errors ?? []);
    this.summarizationErrors.set(transcriptData.metadata?.summarization_errors ?? []);
  }

  private initializeEditableTranscript(job: TranscriptionJob, originalText: string): void {
    const backendResults = job.editedTranscript?.results;
    const editableResults = Array.isArray(backendResults) && backendResults.length > 0
      ? cloneTranscriptResults(backendResults)
      : cloneTranscriptResults(this.originalTranscriptResults());

    this.setEditedTranscriptResults(editableResults);
    this.savedEditedTranscriptSnapshot.set(serializeTranscriptResults(editableResults));
    this.editedTranscript.set(editableResults.length ? composeTranscriptFromResults(editableResults) : originalText);
    this.lastSavedAt.set(null);
    this.saveStatus.set('idle');
  }

  private async persistEditedTranscript(): Promise<boolean> {
    const job = this.job();
    if (!job || !this.hasUnsavedChanges() || this.saveStatus() === 'saving') return false;

    const session = this.editorSession;
    const results = this.editedTranscriptResults();
    const snapshot = serializeTranscriptResults(results);
    this.saveStatus.set('saving');
    try {
      await this.transcriptionsService.saveEditedTranscript(job.id, { editedTranscript: { results } });
      if (session !== this.editorSession) return false;
      this.savedEditedTranscriptSnapshot.set(snapshot);
      this.lastSavedAt.set(Date.now());
      this.saveStatus.set(this.hasUnsavedChanges() ? 'idle' : 'saved');
    } catch (error) {
      if (session !== this.editorSession) return false;
      console.error('Error saving edited transcript:', error);
      this.saveStatus.set('error');
      return false;
    } finally {
      // An edit's debounce may expire while the preceding request is still running.
      if (session === this.editorSession && this.autosaveEnabled &&
          this.autosaveTimeout === null && results !== this.editedTranscriptResults() && this.hasUnsavedChanges()) {
        void this.persistEditedTranscript();
      }
    }
    return true;
  }

  private setEditedTranscriptResults(results: EditableTranscriptResult[]): void {
    this.editedTranscriptResults.set(results);
    this.editedTranscript.set(composeTranscriptFromResults(results));
  }

  private markEditedTranscriptDirty(): void {
    if (this.saveStatus() !== 'saving') this.saveStatus.set('idle');
    this.clearAutosaveTimeout();
    if (this.autosaveEnabled) {
      this.autosaveTimeout = setTimeout(() => {
        this.autosaveTimeout = null;
        void this.persistEditedTranscript();
      }, DEFAULT_APP_SETTINGS.editorDefaults.autosaveDebounceMs);
    }
  }

  private async loadMediaUrl(retried: boolean): Promise<void> {
    const currentJob = this.job();
    if (!currentJob) {
      return;
    }

    try {
      const media = await this.transcriptionsService.getJobMediaUrl(currentJob.id);
      if (this.job()?.id !== currentJob.id) return;
      this.activeMedia.set(media);
      this.isMediaUnavailable.set(false);
      this.mediaErrorRetried = retried;
    } catch (error) {
      if (this.job()?.id !== currentJob.id) return;
      if (this.getErrorStatus(error) === 410) {
        this.isMediaUnavailable.set(true);
        this.activeMedia.set(null);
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

  private clearAutosaveTimeout(): void {
    if (this.autosaveTimeout) {
      clearTimeout(this.autosaveTimeout);
      this.autosaveTimeout = null;
    }
  }

  private resetTranscriptState(): void {
    this.sectionChoice.set('Transcripción');
    this.readingPositions.clear();
    this.languageChoice.set('');
    this.clearAutosaveTimeout();
    clearTimeout(this.wordSeekTimeout);
    this.pendingSeek = null;
    this.resumeOnReady = false;
    this.duration.set(0);
    this.playing.set(false);
    this.videoFolded.set(false);
    this.focusWord.set(0);
    this.transcriptMode.set('original');
    this.transcript.set('');
    this.insertionSide.set(null);
    this.editedTranscript.set('');
    this.originalTranscriptResults.set([]);
    this.editedTranscriptResults.set([]);
    this.savedEditedTranscriptSnapshot.set('');
    this.editingTokenIndex.set(null);
    this.editingTokenValue.set('');
    this.showDeletedTokens.set(false);
    this.summaryContent.set('');
    this.translationsMap.set({});
    this.translationErrors.set([]);
    this.summarizationErrors.set([]);
    this.activeMedia.set(null);
    this.isLoadingMedia.set(false);
    this.isMediaUnavailable.set(false);
    this.playbackTime.set(0);
    this.mediaErrorRetried = false;
    this.saveStatus.set('idle');
    this.lastSavedAt.set(null);
  }

  /**
   * Cancel a pending transcription job
   */
  cancelJob(): void {
    if (this.job()) {
      this.showCancelModal.set(true);
    }
  }

  /**
   * Edit transcription title
   */
  editTitle(): void {
    const job = this.job();
    if (job) {
      this.editTitleValue.set(job.title || '');
      this.showEditTitleModal.set(true);
    }
  }

  /**
   * Delete transcription job
   */
  deleteJob(): void {
    if (this.job()) {
      this.showDeleteModal.set(true);
    }
  }

  onCloseCancelModal(): void {
    this.showCancelModal.set(false);
  }

  onCloseDeleteModal(): void {
    this.showDeleteModal.set(false);
  }

  onCloseEditTitleModal(): void {
    this.showEditTitleModal.set(false);
  }

  onEditTitleInput(event: Event): void {
    const nextTitle = (event.target as HTMLInputElement).value;
    this.editTitleValue.set(nextTitle);
  }

  async onConfirmCancel(): Promise<void> {
    const currentJob = this.job();

    if (!currentJob) {
      this.showCancelModal.set(false);
      return;
    }

    try {
      const canceledJob = await this.transcriptionsService.cancelJob(currentJob.id);
      this.job.set(canceledJob);
      this.showCancelModal.set(false);
      this.toast.success('Transcripción cancelada.');
    } catch (error) {
      console.error('Error canceling job:', error);
      this.toast.error('No pudimos cancelar la transcripción.');
    }
  }

  async onConfirmDelete(): Promise<void> {
    const currentJob = this.job();

    if (!currentJob) {
      this.showDeleteModal.set(false);
      return;
    }

    try {
      await this.transcriptionsService.deleteJob(currentJob.id);
      this.showDeleteModal.set(false);
      this.toast.success('Transcripción eliminada.');
      this.goBack();
    } catch (error) {
      console.error('Error deleting job:', error);
      this.toast.error('No pudimos eliminar la transcripción.');
    }
  }

  async onConfirmEditTitle(): Promise<void> {
    const currentJob = this.job();
    const nextTitle = this.editTitleValue().trim();

    if (!currentJob) {
      this.showEditTitleModal.set(false);
      return;
    }

    if (!nextTitle) {
      this.toast.error('El título no puede estar vacío.');
      return;
    }

    if (nextTitle === currentJob.title) {
      this.showEditTitleModal.set(false);
      return;
    }

    try {
      const updatedJob = await this.transcriptionsService.updateJobTitle(currentJob.id, nextTitle);
      this.job.set(updatedJob);
      this.showEditTitleModal.set(false);
      this.toast.success('Título actualizado.');
    } catch (error) {
      console.error('Error updating title:', error);
      this.toast.error('No pudimos actualizar el título.');
    }
  }
}
