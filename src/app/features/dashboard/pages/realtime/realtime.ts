import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { LANGUAGES } from '../../../../core/integrations/speechmatics/constants';
import { TranscriptionLive } from '../../../../core/services/transcription-live';
import { ToastService } from '../../../../core/services/toast/toast';
import { Button } from '../../../../shared/components/ui/button/button';

@Component({
  selector: 'app-realtime',
  imports: [FormsModule, Button],
  providers: [TranscriptionLive],
  templateUrl: './realtime.html',
  styleUrl: './realtime.scss',
})
export class Realtime {
  readonly live = inject(TranscriptionLive);
  private readonly toast = inject(ToastService);

  language = 'es';
  readonly languages = computed(() => this.live.config()?.languages.map(value => ({
    value, label: LANGUAGES.find(option => option.value === value)?.label ?? value,
  })) ?? []);
  readonly text = computed(() => this.live.final().join(' '));
  readonly labels = {
    idle: 'Listo para empezar',
    requesting: 'Esperando permiso del micrófono',
    connecting: 'Conectando',
    live: 'Micrófono activo',
    finishing: 'Recibiendo el texto final',
    error: 'Sesión interrumpida',
  };

  constructor() {
    void this.reload();
  }

  async reload(): Promise<void> {
    await this.live.load();
    const available = this.languages();
    if (available.length && !available.some(option => option.value === this.language)) {
      this.language = available[0].value;
    }
  }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.text());
      this.toast.success('Texto copiado.');
    } catch {
      this.toast.error('No pudimos copiar el texto. Puedes seleccionarlo o descargarlo.');
    }
  }

  download(): void {
    const url = URL.createObjectURL(new Blob([this.text()], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'transcripcion-en-vivo.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
