import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';

import { LANGUAGES, OPERATING_POINTS } from '../../../../core/integrations/speechmatics/constants';
import { AppSettingsService, DEFAULT_APP_SETTINGS } from '../../../../core/services/app-settings/app-settings';
import { ToastService } from '../../../../core/services/toast/toast';
import { Button } from '../../../../shared/components/ui/button/button';

@Component({
  selector: 'app-settings',
  imports: [FormsModule, Button],
  templateUrl: './settings.html',
  styleUrl: './settings.scss',
})
export class Settings {
  private readonly appSettings = inject(AppSettingsService);
  private readonly toast = inject(ToastService);
  private saved = this.pickPreferences(this.appSettings.load());

  readonly languages = LANGUAGES;
  readonly operatingPoints = OPERATING_POINTS;
  preferences = { ...this.saved };
  saveError = '';

  get hasChanges(): boolean {
    return this.preferences.language !== this.saved.language ||
      this.preferences.operatingPoint !== this.saved.operatingPoint ||
      this.preferences.autosaveEnabled !== this.saved.autosaveEnabled;
  }

  onSave(): void {
    if (!this.hasChanges) return;
    this.saveError = '';
    const current = this.appSettings.load();
    const { language, operatingPoint, autosaveEnabled } = this.preferences;
    try {
      const saved = this.appSettings.save({
        ...current,
        batchDefaults: { ...current.batchDefaults, language, operatingPoint },
        editorDefaults: { ...current.editorDefaults, autosaveEnabled },
      });
      this.saved = this.pickPreferences(saved);
      this.preferences = { ...this.saved };
      this.toast.success('Preferencias guardadas en este navegador.');
    } catch {
      this.saveError = 'El navegador no pudo guardar tus preferencias. Puedes volver a intentarlo.';
    }
  }

  onReset(): void {
    this.preferences = this.pickPreferences(DEFAULT_APP_SETTINGS);
    this.saveError = '';
  }

  private pickPreferences(settings: typeof DEFAULT_APP_SETTINGS) {
    return {
      language: settings.batchDefaults.language,
      operatingPoint: settings.batchDefaults.operatingPoint,
      autosaveEnabled: settings.editorDefaults.autosaveEnabled,
    };
  }
}
