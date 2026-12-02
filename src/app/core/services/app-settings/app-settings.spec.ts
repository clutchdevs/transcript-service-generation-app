import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { AccountSettings, AppSettingsService, preferencesFrom } from './app-settings';
import { Api } from '../api/api';
import { Auth } from '../auth/auth';
import { STORAGE_KEYS } from '../../constants/storage';

describe('AppSettingsService', () => {
  let service: AppSettingsService;
  let get: jest.Mock;
  let patch: jest.Mock;
  let userId: string;

  const local = { batchDefaults: { language: 'en', operatingPoint: 'enhanced' }, editorDefaults: { autosaveEnabled: false } };
  const remote: AccountSettings = {
    configured: true,
    batchDefaults: { language: 'es', operatingPoint: 'standard' },
    editorDefaults: { autosaveEnabled: true },
  };

  beforeEach(() => {
    userId = 'one';
    localStorage.setItem(STORAGE_KEYS.APP_SETTINGS, JSON.stringify(local));
    get = jest.fn().mockReturnValue(of({ success: true, data: remote }));
    patch = jest.fn().mockReturnValue(of({ success: true, data: remote }));
    TestBed.configureTestingModule({
      providers: [
        { provide: Api, useValue: { get, patch } },
        { provide: Auth, useValue: { user: () => ({ id: userId }) } },
      ],
    });
    service = TestBed.inject(AppSettingsService);
  });

  afterEach(() => localStorage.removeItem(STORAGE_KEYS.APP_SETTINGS));

  it('keeps the account and legacy values separate and sends only the provided changes', async () => {
    await firstValueFrom(service.refresh());
    expect(preferencesFrom(service.load())).toEqual(preferencesFrom(remote));
    expect(service.legacyPreferences()?.language).toBe('en');
    await service.save({ autosaveEnabled: false });
    expect(patch).toHaveBeenCalledWith('/api/user/settings', { editorDefaults: { autosaveEnabled: false } });
    expect(localStorage.getItem(STORAGE_KEYS.APP_SETTINGS)).toBe(JSON.stringify(local));

    userId = 'two';
    expect(service.accountSettings()).toBeNull();
  });

  it('uses the legacy browser storage while the route is missing', async () => {
    get.mockReturnValueOnce(throwError(() => ({ status: 404, raw: '<pre>Cannot GET /api/user/settings</pre>' })));
    await firstValueFrom(service.refresh());
    expect(service.usesBrowserSettings()).toBe(true);
    expect(service.load().batchDefaults.language).toBe('en');
    await service.save({ language: 'es' });
    expect(patch).not.toHaveBeenCalled();
    expect(service.legacyPreferences()?.language).toBe('es');

    await firstValueFrom(service.refresh());
    expect(service.usesBrowserSettings()).toBe(false);
    expect(service.accountSettings()).toEqual(remote);
  });

  it('requires manual saving in the editor when account preferences cannot be loaded', async () => {
    get.mockReturnValueOnce(throwError(() => ({ status: 500 })));
    await firstValueFrom(service.refresh());
    expect(service.usesBrowserSettings()).toBe(false);
    expect(service.load().editorDefaults.autosaveEnabled).toBe(false);
  });
});
