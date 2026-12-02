import { Injectable, inject } from '@angular/core';
import { Observable, catchError, defer, firstValueFrom, from, map, of, switchMap, timeout } from 'rxjs';
import { LANGUAGES } from '../../integrations/speechmatics/constants';
import { Api } from '../api/api';
import { Auth } from '../auth/auth';
import { STORAGE_KEYS } from '../../constants/storage';
import { OperatingPoint, SummaryContentType, SummaryLength, SummaryType } from '../../integrations/speechmatics/types';

export interface BatchDefaults {
  language: string;
  operatingPoint: OperatingPoint;
  summarization: {
    enabled: boolean;
    contentType: SummaryContentType;
    length: SummaryLength;
    type: SummaryType;
  };
  translation: {
    enabled: boolean;
    targetLanguages: string[];
  };
}

export interface EditorDefaults {
  autosaveEnabled: boolean;
  autosaveDebounceMs: number;
  startInEditableMode: boolean;
}

export interface RealtimeDefaults {
  region: 'eu' | 'us';
  maxDelay: number;
  enablePartials: boolean;
  diarization: 'none' | 'speaker' | 'channel';
}

export interface AppSettingsData {
  batchDefaults: BatchDefaults;
  editorDefaults: EditorDefaults;
  realtimeDefaults: RealtimeDefaults;
}

export const DEFAULT_APP_SETTINGS: AppSettingsData = {
  batchDefaults: {
    language: 'es',
    operatingPoint: 'standard',
    summarization: {
      enabled: false,
      contentType: 'auto',
      length: 'brief',
      type: 'bullets',
    },
    translation: {
      enabled: false,
      targetLanguages: [],
    },
  },
  editorDefaults: {
    autosaveEnabled: true,
    autosaveDebounceMs: 1500,
    startInEditableMode: false,
  },
  realtimeDefaults: {
    region: 'eu',
    maxDelay: 1,
    enablePartials: true,
    diarization: 'none',
  },
};

export interface AccountPreferences {
  language: string;
  operatingPoint: OperatingPoint;
  autosaveEnabled: boolean;
}

export interface AccountSettings {
  configured: boolean;
  batchDefaults: Pick<AccountPreferences, 'language' | 'operatingPoint'>;
  editorDefaults: Pick<AccountPreferences, 'autosaveEnabled'>;
}

const SETTINGS_PATH = '/api/user/settings';

export function preferencesFrom(settings: Omit<AccountSettings, 'configured'>): AccountPreferences {
  return {
    language: settings.batchDefaults.language,
    operatingPoint: settings.batchDefaults.operatingPoint,
    autosaveEnabled: settings.editorDefaults.autosaveEnabled,
  };
}

@Injectable({ providedIn: 'root' })
export class AppSettingsService {
  private readonly api = inject(Api);
  private readonly auth = inject(Auth);
  private account: { userId: string; settings: AccountSettings } | null = null;
  private browserAccount: string | null = null;

  accountSettings(): AccountSettings | null {
    return this.account?.userId === this.auth.user()?.id ? this.account?.settings ?? null : null;
  }

  usesBrowserSettings(): boolean {
    return this.browserAccount !== null && this.browserAccount === this.auth.user()?.id;
  }

  load(): AppSettingsData {
    const remote = this.accountSettings();
    const browser = this.usesBrowserSettings() ? this.legacyPreferences() ?? preferencesFrom(DEFAULT_APP_SETTINGS) : null;
    return {
      ...DEFAULT_APP_SETTINGS,
      batchDefaults: {
        ...DEFAULT_APP_SETTINGS.batchDefaults,
        language: remote?.batchDefaults.language ?? browser?.language ?? DEFAULT_APP_SETTINGS.batchDefaults.language,
        operatingPoint: remote?.batchDefaults.operatingPoint ?? browser?.operatingPoint ?? DEFAULT_APP_SETTINGS.batchDefaults.operatingPoint,
      },
      editorDefaults: {
        ...DEFAULT_APP_SETTINGS.editorDefaults,
        autosaveEnabled: remote?.editorDefaults.autosaveEnabled ?? browser?.autosaveEnabled ?? false,
      },
    };
  }

  refresh(): Observable<AccountSettings | null> {
    return defer(() => {
      this.account = null;
      this.browserAccount = null;
      return this.auth.user()?.id ? of(undefined) : from(this.auth.ensureProfile());
    }).pipe(
      switchMap(() => {
        const userId = this.auth.user()?.id;
        if (!userId) return of(null);
        return this.api.get<AccountSettings>(SETTINGS_PATH).pipe(
          map(response => this.remember(userId, response.success ? response.data : undefined)),
          catchError((error: { status?: number; raw?: unknown }) => {
            if (error.status === 404 && typeof error.raw === 'string' && error.raw.includes('Cannot GET ' + SETTINGS_PATH) &&
                this.auth.user()?.id === userId) {
              this.browserAccount = userId;
            }
            return of(null);
          }),
        );
      }),
      timeout(4000),
      catchError(() => of(null)),
    );
  }

  async save(patch: Partial<AccountPreferences>): Promise<AccountSettings> {
    const userId = this.auth.user()?.id;
    if (!userId) throw new Error('Account unavailable');
    if (this.usesBrowserSettings()) {
      const { language, operatingPoint, autosaveEnabled } = { ...preferencesFrom(this.load()), ...patch };
      const local = { batchDefaults: { language, operatingPoint }, editorDefaults: { autosaveEnabled } };
      localStorage.setItem(STORAGE_KEYS.APP_SETTINGS, JSON.stringify(local));
      return { ...local, configured: false };
    }
    const { autosaveEnabled, ...batchDefaults } = patch;
    const response = await firstValueFrom(this.api.patch<AccountSettings>(SETTINGS_PATH, {
      ...(Object.keys(batchDefaults).length ? { batchDefaults } : {}),
      ...(autosaveEnabled === undefined ? {} : { editorDefaults: { autosaveEnabled } }),
    }).pipe(timeout(10000)));
    const saved = response.success && response.data && this.remember(userId, response.data);
    if (!saved) throw new Error('Preferences unavailable');
    return saved;
  }

  legacyPreferences(): AccountPreferences | null {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.APP_SETTINGS);
      if (!raw) return null;
      const stored = JSON.parse(raw) as Partial<AppSettingsData> | null;
      const batch = stored?.batchDefaults;
      const autosave = stored?.editorDefaults?.autosaveEnabled;
      const defaults = preferencesFrom(DEFAULT_APP_SETTINGS);
      return {
        language: LANGUAGES.some(option => option.value === batch?.language) ? batch!.language : defaults.language,
        operatingPoint: batch?.operatingPoint === 'enhanced' ? 'enhanced' : 'standard',
        autosaveEnabled: typeof autosave === 'boolean' ? autosave : defaults.autosaveEnabled,
      };
    } catch {
      return null;
    }
  }

  private remember(userId: string, settings: AccountSettings | undefined): AccountSettings | null {
    if (this.auth.user()?.id !== userId) return null;
    if (typeof settings?.configured !== 'boolean' ||
        !LANGUAGES.some(option => option.value === settings.batchDefaults?.language) ||
        (settings.batchDefaults.operatingPoint !== 'standard' && settings.batchDefaults.operatingPoint !== 'enhanced') ||
        typeof settings.editorDefaults?.autosaveEnabled !== 'boolean') return null;
    this.account = { userId, settings };
    return settings;
  }
}
