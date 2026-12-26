import { DatePipe } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { LANGUAGES } from '../../../../core/integrations/speechmatics/constants';
import { Auth } from '../../../../core/services/auth/auth';
import { TranscriptionLive } from '../../../../core/services/transcription-live';
import { ToastService } from '../../../../core/services/toast/toast';
import { Button } from '../../../../shared/components/ui/button/button';
import { Modal } from '../../../../shared/components/ui/modal/modal';
import { SelectComponent } from '../../../../shared/components/ui/select/select';

@Component({
  selector: 'app-realtime',
  imports: [DatePipe, FormsModule, Button, Modal, SelectComponent],
  providers: [TranscriptionLive],
  host: {
    '(window:beforeunload)': 'beforeUnload($event)',
    '(window:offline)': 'live.connectionLost()',
    '(scroll)': 'trackScroll()',
  },
  templateUrl: './realtime.html',
  styleUrl: './realtime.scss',
})
export class Realtime {
  readonly live = inject(TranscriptionLive);
  private readonly toast = inject(ToastService);
  private readonly auth = inject(Auth);
  private readonly router = inject(Router);
  private readonly viewport = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private owner?: string;
  private get draftKey(): string { return 'realtime.draft.' + this.owner; }
  private readonly exportedText = signal('');
  private leaveDecision?: (leave: boolean) => void;
  private followEnd = true;

  language = 'es';
  recordAudio = false;
  readonly lostRecording = signal(false);
  readonly saveError = signal('');
  readonly canSave = computed(() => !!this.live.config()?.history && !!this.text() && !this.live.running() && !this.live.saved());
  readonly hasUnsavedAudio = computed(() => !!this.live.audioUrl() && !this.live.saved()?.hasAudio);
  readonly hasResult = computed(() => !!this.text() || !!this.live.audioUrl());
  readonly languages = computed(() => this.live.config()?.languages.map(value => ({
    value, label: LANGUAGES.find(option => option.value === value)?.label ?? value,
  })) ?? []);
  readonly text = computed(() => this.live.final().join(' '));
  readonly hasUnexportedText = computed(() => !!this.text() && !this.live.saved() && this.text() !== this.exportedText());
  private readonly needsConfirmation = computed(() => this.live.running() || this.live.saving() || this.hasUnexportedText() || this.hasUnsavedAudio());
  readonly savedInTab = signal(false);
  readonly leaveOpen = signal(false);
  readonly resetOpen = signal(false);
  readonly elapsedMs = signal(0);
  readonly labels = {
    idle: 'Micrófono detenido',
    requesting: 'Esperando permiso…',
    connecting: 'Conectando…',
    live: 'Micrófono activo',
    finishing: 'Recibiendo el último fragmento…',
    error: 'Sesión interrumpida',
  };

  constructor() {
    void this.reload();
    effect(() => this.persistDraft());
    effect(onCleanup => {
      if (this.live.state() !== 'live') return;
      const started = Date.now();
      const offset = untracked(this.elapsedMs);
      const timer = setInterval(() => this.elapsedMs.set(offset + Date.now() - started), 1000);
      onCleanup(() => clearInterval(timer));
    });
    afterRenderEffect(() => {
      if (!this.live.running()) {
        this.viewport.scrollTop = 0;
      } else if (this.live.running() && (this.live.partial() || this.text()) && this.followEnd) {
        this.viewport.scrollTop = this.viewport.scrollHeight;
      }
    });
  }

  trackScroll(): void {
    const { scrollHeight, clientHeight, scrollTop } = this.viewport;
    this.followEnd = scrollHeight - clientHeight - scrollTop < 48;
  }

  start(): void {
    this.followEnd = true;
    this.saveError.set('');
    this.elapsedMs.set(Math.round(this.live.duration() * 1000));
    void this.live.start(this.language, this.recordAudio);
  }

  newSession(): void {
    if (this.live.saved() && !this.hasUnsavedAudio()) this.reset();
    else this.resetOpen.set(true);
  }

  openSaved(): void {
    const saved = this.live.saved();
    if (saved) void this.router.navigate(['/dashboard/transcriptions', saved.id]);
  }

  async save(next: 'stay' | 'new' | 'leave' = 'stay', withAudio = this.hasUnsavedAudio()): Promise<void> {
    if (!this.canSave() || this.live.saving() || !this.owner || this.auth.user()?.id !== this.owner) return;
    this.saveError.set('');
    const when = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date());
    try {
      const saved = await this.live.save(this.language, 'Sesión del ' + when, withAudio);
      if (!saved) return;
      this.persistDraft();
      this.toast.success(saved.hasAudio ? 'Transcripción y audio guardados.' : 'Transcripción guardada.');
      if (next === 'new') this.reset();
      if (next === 'leave') this.finishLeave(true);
    } catch (error) {
      this.resetOpen.set(false);
      if (this.leaveOpen()) this.finishLeave(false);
      const status = (error as { status?: number })?.status;
      this.saveError.set(status === 409
        ? 'Este borrador ya se usó. Revisa Mis transcripciones antes de descartarlo.'
        : status === 413 ? 'El archivo es demasiado grande. Puedes descargarlo y guardar solo el texto.'
        : 'No pudimos confirmar el guardado. Conservamos el borrador para que puedas reintentar.');
      this.viewport.scrollTop = 0;
    }
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.needsConfirmation()) event.preventDefault();
  }

  canLeave(): boolean | Promise<boolean> {
    if (this.live.saving()) return false;
    if (!this.auth.isAuthenticated() || !this.needsConfirmation()) return true;
    this.resetOpen.set(false);
    this.leaveDecision?.(false);
    this.leaveOpen.set(true);
    return new Promise(resolve => this.leaveDecision = resolve);
  }

  finishLeave(leave: boolean): void {
    this.leaveOpen.set(false);
    this.leaveDecision?.(leave);
    this.leaveDecision = undefined;
  }

  async confirmLeave(): Promise<void> {
    if (this.live.running()) {
      const decision = this.leaveDecision;
      await this.live.stop();
      if (decision !== this.leaveDecision) return;
      this.persistDraft();
      if (this.live.state() === 'error' || this.hasUnsavedAudio() || (this.hasUnexportedText() && !this.savedInTab())) {
        this.finishLeave(false);
        return;
      }
    }
    this.finishLeave(true);
  }

  reset(): void {
    if (this.live.running() || this.live.saving()) return;
    this.resetOpen.set(false);
    try {
      if (this.owner) sessionStorage.removeItem(this.draftKey);
    } catch {
      if (this.savedInTab()) {
        this.toast.error('No pudimos borrar el borrador de esta pestaña.');
        return;
      }
    }
    this.live.clearTranscript();
    this.recordAudio = false;
    this.lostRecording.set(false);
    this.saveError.set('');
    this.exportedText.set('');
    this.savedInTab.set(false);
    this.viewport.scrollTop = 0;
  }

  private restoreDraft(): void {
    if (!this.owner) return;
    try {
      const saved = sessionStorage.getItem(this.draftKey);
      if (!saved) return;
      const draft = JSON.parse(saved);
      if (typeof draft?.text !== 'string' || !draft.text.trim()) return;
      this.live.restore(draft.text, draft.history);
      this.lostRecording.set(!!draft.hadAudio);
      if (typeof draft.language === 'string') this.language = draft.language;
      if (draft.exported === true) this.exportedText.set(draft.text);
    } catch {
      // Storage can be unavailable in private browsing.
      this.savedInTab.set(false);
    }
  }

  private persistDraft(): void {
    const text = this.text();
    if (!text || !this.owner || this.auth.user()?.id !== this.owner) return;
    try {
      if (this.live.saved()) {
        sessionStorage.removeItem(this.draftKey);
        this.savedInTab.set(false);
        return;
      }
      const history = this.live.snapshot();
      history.interrupted ||= this.live.running();
      const draft = {
        text, language: this.language, exported: !this.hasUnexportedText(),
        hadAudio: this.recordAudio || this.lostRecording(),
      };
      try {
        sessionStorage.setItem(this.draftKey, JSON.stringify({ ...draft, history }));
      } catch {
        // A long transcript can exceed sessionStorage. Keep the text if it still fits.
        sessionStorage.setItem(this.draftKey, JSON.stringify({ ...draft, history: { ...history, results: [] } }));
      }
      this.savedInTab.set(true);
    } catch {
      this.savedInTab.set(false);
    }
  }

  async reload(): Promise<void> {
    // The route can open while the dashboard is still resolving the signed-in profile.
    if (!this.owner) {
      if (!this.auth.user()?.id) await this.auth.ensureProfile();
      this.owner = this.auth.user()?.id;
      if (!this.owner) {
        this.live.issue.set('No pudimos comprobar tu cuenta. Vuelve a intentarlo antes de iniciar el micrófono.');
        return;
      }
      this.restoreDraft();
    }
    await this.live.load();
    const available = this.languages();
    if (available.length && !available.some(option => option.value === this.language)) {
      this.language = available[0].value;
    }
  }

  async copy(): Promise<void> {
    const text = this.text();
    try {
      await navigator.clipboard.writeText(text);
      if (text === this.text()) this.exportedText.set(text);
      this.toast.success('Texto copiado.');
    } catch {
      this.toast.error('No pudimos copiar el texto. Puedes seleccionarlo o descargarlo.');
    }
  }

  download(): void {
    const text = this.text();
    const url = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'transcripcion-en-vivo.txt';
    link.click();
    this.exportedText.set(text);
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
