import { DatePipe } from '@angular/common';
import { Component, ElementRef, afterRenderEffect, computed, effect, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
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
  private readonly viewport = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly owner = this.auth.user()?.id;
  private readonly draftKey = 'realtime.draft.' + this.owner;
  private readonly exportedText = signal('');
  private leaveDecision?: (leave: boolean) => void;
  private followEnd = true;

  language = 'es';
  readonly languages = computed(() => this.live.config()?.languages.map(value => ({
    value, label: LANGUAGES.find(option => option.value === value)?.label ?? value,
  })) ?? []);
  readonly text = computed(() => this.live.final().join(' '));
  readonly hasUnexportedText = computed(() => !!this.text() && this.text() !== this.exportedText());
  private readonly needsConfirmation = computed(() => this.live.running() || this.hasUnexportedText());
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
    this.restoreDraft();
    void this.reload();
    effect(() => this.persistDraft());
    effect(onCleanup => {
      if (this.live.state() !== 'live') return;
      const started = Date.now();
      this.elapsedMs.set(0);
      const timer = setInterval(() => this.elapsedMs.set(Date.now() - started), 1000);
      onCleanup(() => clearInterval(timer));
    });
    afterRenderEffect(() => {
      if (this.live.state() === 'error') {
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
    void this.live.start(this.language);
  }

  beforeUnload(event: BeforeUnloadEvent): void {
    if (this.needsConfirmation()) event.preventDefault();
  }

  canLeave(): boolean | Promise<boolean> {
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
      if (this.live.state() === 'error' || (this.hasUnexportedText() && !this.savedInTab())) {
        this.finishLeave(false);
        return;
      }
    }
    this.finishLeave(true);
  }

  reset(): void {
    this.resetOpen.set(false);
    if (this.live.running()) return;
    try {
      if (this.owner) sessionStorage.removeItem(this.draftKey);
    } catch {
      this.toast.error('No pudimos borrar el borrador de esta pestaña.');
      return;
    }
    this.live.clearTranscript();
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
      this.live.final.set([draft.text]);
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
      const draft = { text, language: this.language, exported: !this.hasUnexportedText() };
      sessionStorage.setItem(this.draftKey, JSON.stringify(draft));
      this.savedInTab.set(true);
    } catch {
      this.savedInTab.set(false);
    }
  }

  async reload(): Promise<void> {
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
