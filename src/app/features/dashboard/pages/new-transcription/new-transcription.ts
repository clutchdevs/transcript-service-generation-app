import { Component, DestroyRef, ElementRef, ViewChild, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';

import { Button } from '../../../../shared/components/ui/button/button';
import { Modal } from '../../../../shared/components/ui/modal/modal';
import { LANGUAGES, OPERATING_POINTS, TRANSLATION_TARGET_OPTIONS, SelectOption } from '../../../../core/integrations/speechmatics/constants';
import { NavigationService, ROUTES } from '../../../../core/services/navigation/navigation';
import { OperatingPoint, CreateJobConfig, SummaryContentType, SummaryLength, SummaryType } from '../../../../core/integrations/speechmatics/types';
import { Transcriptions } from '../../../../core/services/transcriptions/transcriptions';
import { AppSettingsService, BatchDefaults } from '../../../../core/services/app-settings/app-settings';

@Component({
  selector: 'app-new-transcription',
  imports: [Button, Modal, RouterLink],
  templateUrl: './new-transcription.html',
  styleUrl: './new-transcription.scss'
})
export class NewTranscription {
  readonly languages = LANGUAGES;
  readonly operatingPoints = OPERATING_POINTS;

  private navigation = inject(NavigationService);
  private transcriptions = inject(Transcriptions);
  private appSettings = inject(AppSettingsService);
  private destroyRef = inject(DestroyRef);
  private initialOptions = '';
  readonly listRoute = ROUTES.DASHBOARD.TRANSCRIPTIONS;

  readonly selectedLanguage = signal('es');
  readonly selectedOperatingPoint = signal<OperatingPoint>('standard');
  readonly selectedFile = signal<File | null>(null);
  private readonly MAX_FILE_SIZE_BYTES = 500 * 1024 * 1024; // 500 MB
  readonly maxTranslationTargets = 5;
  private readonly SUPPORTED_MEDIA_EXTENSIONS = new Set(['wav', 'mp3', 'aac', 'ogg', 'mpeg', 'amr', 'm4a', 'flac', 'webm', 'mp4', 'mov']);

  readonly isSummarizationEnabled = signal(false);
  readonly summaryContentType = signal<SummaryContentType>('auto');
  readonly summaryLength = signal<SummaryLength>('brief');
  readonly summaryType = signal<SummaryType>('bullets');

  readonly isTranslationEnabled = signal(false);
  readonly selectedTargetLanguages = signal<string[]>([]);

  readonly summaryContentTypeOptions: SelectOption[] = [
    { value: 'auto', label: 'Automático' },
    { value: 'conversational', label: 'Conversacional' },
    { value: 'informative', label: 'Informativo' },
  ];
  readonly summaryLengthOptions: SelectOption[] = [
    { value: 'brief', label: 'Breve' },
    { value: 'detailed', label: 'Detallado' },
  ];
  readonly summaryTypeOptions: SelectOption[] = [
    { value: 'bullets', label: 'Viñetas' },
    { value: 'paragraphs', label: 'Párrafos' },
  ];
  readonly translationTargetOptions = computed(() => this.getTranslationTargetOptions(this.selectedLanguage()));
  readonly translationHelpText = computed(() => {
    if (this.selectedLanguage() === 'en') {
      return 'Desde inglés puedes traducir a un máximo de cinco idiomas.';
    }

    if (this.isTranslationAvailable()) {
      return 'Desde este idioma puedes traducir al inglés.';
    }

    return 'El idioma del archivo no admite traducción.';
  });

  readonly isLoading = signal(false);
  readonly error = signal<string | null>(null);
  readonly submitError = signal<{ message: string; checkList: boolean } | null>(null);
  readonly needsTranslationTarget = computed(() =>
    this.isTranslationEnabled() && this.selectedTargetLanguages().length === 0
  );
  readonly isTranslationAvailable = computed(() => this.translationTargetOptions().length > 0);
  readonly canSubmit = computed(() => {
    return !!this.selectedFile() && !this.isLoading() && !this.needsTranslationTarget();
  });

  @ViewChild('fileInput') fileInput!: ElementRef<HTMLInputElement>;
  @ViewChild('browseButton', { read: ElementRef }) private browseButton!: ElementRef<HTMLElement>;

  readonly confirmOpen = signal(false);

  constructor() {
    const settings = this.appSettings.load();
    this.applyBatchDefaults(settings.batchDefaults);
  }

  isDirty(): boolean {
    return !!this.selectedFile() || this.serializeOptions() !== this.initialOptions;
  }

  private serializeOptions(): string {
    return JSON.stringify([
      this.selectedLanguage(),
      this.selectedOperatingPoint(),
      this.isSummarizationEnabled(),
      this.summaryContentType(),
      this.summaryLength(),
      this.summaryType(),
      this.isTranslationEnabled(),
      [...this.selectedTargetLanguages()].sort(),
    ]);
  }

  onCancel(): void {
    if (this.isLoading()) return;
    if (this.isDirty()) {
      this.confirmOpen.set(true);
    } else {
      this.navigation.navigate(this.listRoute);
    }
  }

  onConfirmLeave(): void {
    this.confirmOpen.set(false);
    this.navigation.navigate(this.listRoute);
  }

  onCloseConfirm(): void {
    this.confirmOpen.set(false);
  }

  onBrowseFiles(): void {
    this.fileInput?.nativeElement.click();
  }

  onFileSelected(event: Event): void {
    const input = event.target as HTMLInputElement;
    if (input.files?.length) {
      this.selectFiles(input.files);
    }
    // Read the selected file from state and allow selecting the same file again.
    input.value = '';
  }

  onDragOver(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = this.isLoading() ? 'none' : 'copy';
  }

  onDrop(event: DragEvent): void {
    if (!event.dataTransfer?.types.includes('Files')) return;
    event.preventDefault();
    this.selectFiles(event.dataTransfer.files);
  }

  private selectFiles(files: FileList): void {
    if (this.isLoading()) return;
    if (files.length !== 1) {
      this.error.set('Selecciona un solo archivo por transcripción.');
      return;
    }
    const file = files[0];
    // Validate type and size. Backend keeps the multipart field as audioFile but accepts audio/video media.
    const isSupportedMedia = this.isSupportedMediaFile(file);
    const isSizeOk = file.size <= this.MAX_FILE_SIZE_BYTES;
    if (!isSupportedMedia) {
      this.error.set('El archivo debe ser de audio o video compatible.');
      return;
    }
    if (!isSizeOk) {
      this.error.set('El archivo excede el tamaño máximo de 500 MB.');
      return;
    }
    if (file.size === 0) {
      this.error.set('El archivo está vacío. Selecciona otro archivo.');
      return;
    }
    this.error.set(null);
    this.selectedFile.set(file);
  }

  onLanguageChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedLanguage.set(value);

    if (!this.isTranslationAvailable()) {
      this.isTranslationEnabled.set(false);
      this.selectedTargetLanguages.set([]);
    }

    this.selectedTargetLanguages.update((languages) => this.filterValidTranslationTargets(value, languages));
  }

  onOperatingPointChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value as OperatingPoint;
    this.selectedOperatingPoint.set(value);
  }

  onSummarizationToggle(event: Event): void {
    this.isSummarizationEnabled.set((event.target as HTMLInputElement).checked);
  }

  onTranslationToggle(event: Event): void {
    const enabled = (event.target as HTMLInputElement).checked;
    if (enabled && !this.isTranslationAvailable()) {
      this.isTranslationEnabled.set(false);
      return;
    }

    this.isTranslationEnabled.set(enabled);
    if (!enabled) {
      this.selectedTargetLanguages.set([]);
      return;
    }

    this.selectedTargetLanguages.update((languages) => this.filterValidTranslationTargets(this.selectedLanguage(), languages));
  }

  onSummaryContentTypeChange(event: Event): void {
    this.summaryContentType.set((event.target as HTMLSelectElement).value as SummaryContentType);
  }

  onSummaryLengthChange(event: Event): void {
    this.summaryLength.set((event.target as HTMLSelectElement).value as SummaryLength);
  }

  onSummaryTypeChange(event: Event): void {
    this.summaryType.set((event.target as HTMLSelectElement).value as SummaryType);
  }

  onTargetLanguageToggle(event: Event): void {
    const checkbox = event.target as HTMLInputElement;
    const code = checkbox.value;

    if (checkbox.checked) {
      if (this.selectedTargetLanguages().length >= this.maxTranslationTargets) {
        checkbox.checked = false;
        return;
      }
      this.selectedTargetLanguages.update((languages) => languages.includes(code) ? languages : [...languages, code]);
      return;
    }

    this.selectedTargetLanguages.update((languages) => languages.filter((lang) => lang !== code));
  }

  isTargetLanguageSelected(code: string): boolean {
    return this.selectedTargetLanguages().includes(code);
  }

  isTargetLanguageDisabled(code: string): boolean {
    if (code === this.selectedLanguage()) {
      return true;
    }
    if (!this.translationTargetOptions().some((option) => option.value === code)) {
      return true;
    }
    if (this.isTargetLanguageSelected(code)) {
      return false;
    }
    return this.selectedTargetLanguages().length >= this.maxTranslationTargets;
  }

  async onCreate(): Promise<void> {
    if (this.isLoading()) return;
    const selectedFile = this.selectedFile();
    const selectedLanguage = this.selectedLanguage();
    if (!selectedFile) {
      this.error.set('Selecciona un archivo de audio o video.');
      return;
    }
    if (!selectedLanguage) {
      this.error.set('Selecciona un idioma.');
      return;
    }

    if (this.needsTranslationTarget()) {
      return;
    }

    this.isLoading.set(true);
    this.submitError.set(null);
    try {
      const config: CreateJobConfig = {
        type: 'transcription',
        transcription_config: {
          language: selectedLanguage,
          operating_point: this.selectedOperatingPoint(),
        },
      };

      if (this.isSummarizationEnabled()) {
        config.summarization_config = {
          content_type: this.summaryContentType(),
          summary_length: this.summaryLength(),
          summary_type: this.summaryType(),
        };
      }

      if (this.isTranslationEnabled()) {
        config.translation_config = {
          target_languages: this.selectedTargetLanguages(),
        };
      }

      await this.transcriptions.createJob(config, selectedFile);
      if (!this.destroyRef.destroyed) this.navigation.navigate(this.listRoute);
    } catch (error: unknown) {
      const status = (error as { status?: number } | null)?.status;
      this.submitError.set(this.describeSubmitError(status));
    } finally {
      this.isLoading.set(false);
    }
  }

  private describeSubmitError(status?: number): { message: string; checkList: boolean } {
    switch (status) {
      case 400:
      case 422:
        return { message: 'El servicio rechazó el archivo o la configuración. Revisa las opciones o elige otro archivo.', checkList: false };
      case 413:
        return { message: 'El servidor rechazó el tamaño del archivo. Elige un archivo más pequeño.', checkList: false };
      case 415:
        return { message: 'El servidor rechazó el formato. Elige otro archivo de audio o video.', checkList: false };
      case 429:
        return { message: 'Hay demasiadas solicitudes. Espera unos segundos antes de reintentar.', checkList: false };
      default:
        return {
          message: status === 0
            ? 'Se perdió la conexión antes de confirmar el envío. Revisa el listado antes de reintentar.'
            : 'No pudimos confirmar la transcripción. Revisa el listado antes de reintentar.',
          checkList: true,
        };
    }
  }

  clearSelectedFile(): void {
    this.clearSelectedFileOnly();
    this.error.set(null);
    this.browseButton.nativeElement.querySelector('button')?.focus();
  }

  private clearSelectedFileOnly(): void {
    this.selectedFile.set(null);
    if (this.fileInput?.nativeElement) {
      this.fileInput.nativeElement.value = '';
    }
  }

  onClearAll(): void {
    this.clearSelectedFileOnly();
    const settings = this.appSettings.load();
    this.applyBatchDefaults(settings.batchDefaults);
    this.error.set(null);
    this.submitError.set(null);
  }

  private applyBatchDefaults(batchDefaults: BatchDefaults): void {
    this.selectedLanguage.set(batchDefaults.language);
    this.selectedOperatingPoint.set(batchDefaults.operatingPoint);

    this.isSummarizationEnabled.set(batchDefaults.summarization.enabled);
    this.summaryContentType.set(batchDefaults.summarization.contentType);
    this.summaryLength.set(batchDefaults.summarization.length);
    this.summaryType.set(batchDefaults.summarization.type);

    this.isTranslationEnabled.set(batchDefaults.translation.enabled);
    this.selectedTargetLanguages.set(this.filterValidTranslationTargets(this.selectedLanguage(), batchDefaults.translation.targetLanguages));

    if (!this.isTranslationAvailable()) {
      this.isTranslationEnabled.set(false);
      this.selectedTargetLanguages.set([]);
    }
    this.initialOptions = this.serializeOptions();
  }

  formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    const value = parseFloat((bytes / Math.pow(k, i)).toFixed(1));
    return `${value} ${sizes[i]}`;
  }

  private isSupportedMediaFile(file: File): boolean {
    const extension = file.name.split('.').pop()?.toLowerCase() ?? '';
    const hasSupportedExtension = this.SUPPORTED_MEDIA_EXTENSIONS.has(extension);
    const hasSupportedMime = file.type.startsWith('audio/') || file.type.startsWith('video/');

    return hasSupportedExtension && (hasSupportedMime || file.type === '');
  }

  private getTranslationTargetOptions(sourceLanguage: string): SelectOption[] {
    if (sourceLanguage === 'en') {
      return TRANSLATION_TARGET_OPTIONS;
    }

    const canTranslateToEnglish = TRANSLATION_TARGET_OPTIONS.some((option) => option.value === sourceLanguage);
    return canTranslateToEnglish ? [{ value: 'en', label: 'Inglés' }] : [];
  }

  private filterValidTranslationTargets(sourceLanguage: string, targetLanguages: string[]): string[] {
    const validTargets = new Set(this.getTranslationTargetOptions(sourceLanguage).map((option) => option.value));
    return targetLanguages
      .filter((code) => code !== sourceLanguage && validTargets.has(code))
      .slice(0, this.maxTranslationTargets);
  }
}
