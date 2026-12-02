import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { firstValueFrom } from 'rxjs';

import { LANGUAGES, OPERATING_POINTS } from '../../../../core/integrations/speechmatics/constants';
import { AccountPreferences, AccountSettings, AppSettingsService, DEFAULT_APP_SETTINGS, preferencesFrom } from '../../../../core/services/app-settings/app-settings';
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
  private saved = preferencesFrom(this.appSettings.load());

  readonly languages = LANGUAGES;
  readonly operatingPoints = OPERATING_POINTS;
  preferences = { ...this.saved };
  readonly browserOnly = signal(this.appSettings.usesBrowserSettings());
  readonly available = signal(this.appSettings.accountSettings() !== null || this.browserOnly());
  readonly busy = signal(false);
  readonly saveError = signal('');
  readonly legacy = this.appSettings.legacyPreferences();
  readonly offerImport = signal(this.appSettings.accountSettings()?.configured === false && this.legacy !== null);

  get hasChanges(): boolean {
    return this.preferences.language !== this.saved.language ||
      this.preferences.operatingPoint !== this.saved.operatingPoint ||
      this.preferences.autosaveEnabled !== this.saved.autosaveEnabled;
  }

  async onSave(): Promise<void> {
    if (!this.hasChanges || !this.available() || this.busy()) return;
    const { language, operatingPoint, autosaveEnabled } = this.preferences;
    await this.persist({
      ...(language !== this.saved.language ? { language } : {}),
      ...(operatingPoint !== this.saved.operatingPoint ? { operatingPoint } : {}),
      ...(autosaveEnabled !== this.saved.autosaveEnabled ? { autosaveEnabled } : {}),
    });
  }

  onReset(): void {
    this.preferences = preferencesFrom(DEFAULT_APP_SETTINGS);
    this.saveError.set('');
  }

  async refresh(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.saveError.set('');
    try {
      const current = await firstValueFrom(this.appSettings.refresh());
      this.browserOnly.set(this.appSettings.usesBrowserSettings());
      if (!current) {
        if (this.browserOnly()) {
          this.available.set(true);
          this.applyRemote({ ...this.appSettings.load(), configured: false });
        } else {
          this.saveError.set('No pudimos cargar las preferencias de tu cuenta. Inténtalo de nuevo.');
        }
        return;
      }
      this.available.set(true);
      this.applyRemote(current);
    } finally {
      this.busy.set(false);
    }
  }

  async importLegacy(): Promise<void> {
    if (!this.legacy || !this.offerImport() || this.busy() || this.hasChanges) return;
    this.busy.set(true);
    this.saveError.set('');
    try {
      const current = await firstValueFrom(this.appSettings.refresh());
      if (!current) {
        this.saveError.set('No pudimos verificar las preferencias de tu cuenta. Inténtalo de nuevo.');
      } else if (current.configured) {
        this.applyRemote(current);
        this.toast.info('Cargamos las preferencias que ya se habían guardado en tu cuenta.');
      } else {
        this.applyRemote(await this.appSettings.save(this.legacy));
        this.toast.success('Preferencias importadas a tu cuenta.');
      }
    } catch {
      this.saveError.set('No pudimos importar las preferencias. Inténtalo de nuevo.');
    } finally {
      this.busy.set(false);
    }
  }

  private async persist(patch: Partial<AccountPreferences>): Promise<void> {
    this.busy.set(true);
    this.saveError.set('');
    try {
      this.applyRemote(await this.appSettings.save(patch));
      this.toast.success(this.browserOnly() ? 'Preferencias guardadas en este navegador.' : 'Preferencias guardadas en tu cuenta.');
    } catch {
      this.saveError.set('No pudimos guardar tus preferencias. Puedes volver a intentarlo.');
    } finally {
      this.busy.set(false);
    }
  }

  private applyRemote(settings: AccountSettings): void {
    this.saved = preferencesFrom(settings);
    this.preferences = { ...this.saved };
    this.offerImport.set(!this.browserOnly() && !settings.configured && this.legacy !== null);
  }
}
