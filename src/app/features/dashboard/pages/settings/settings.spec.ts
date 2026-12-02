import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';

import { AppSettingsService, DEFAULT_APP_SETTINGS } from '../../../../core/services/app-settings/app-settings';
import { ToastService } from '../../../../core/services/toast/toast';
import { Settings } from './settings';

describe('Settings', () => {
  let fixture: ComponentFixture<Settings>;
  let component: Settings;
  let appSettings: {
    load: jest.Mock; save: jest.Mock; refresh: jest.Mock; legacyPreferences: jest.Mock;
    accountSettings: jest.Mock; usesBrowserSettings: jest.Mock;
  };

  const remote = {
    configured: true,
    batchDefaults: { language: 'en', operatingPoint: 'standard' },
    editorDefaults: { autosaveEnabled: false },
  };

  beforeEach(async () => {
    appSettings = {
      load: jest.fn().mockReturnValue({
        ...DEFAULT_APP_SETTINGS,
        batchDefaults: { ...DEFAULT_APP_SETTINGS.batchDefaults, ...remote.batchDefaults },
        editorDefaults: { ...DEFAULT_APP_SETTINGS.editorDefaults, ...remote.editorDefaults },
      }),
      save: jest.fn().mockResolvedValue(remote),
      refresh: jest.fn().mockReturnValue(of(remote)),
      legacyPreferences: jest.fn().mockReturnValue(null),
      accountSettings: jest.fn().mockReturnValue(remote),
      usesBrowserSettings: jest.fn().mockReturnValue(false),
    };
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        { provide: AppSettingsService, useValue: appSettings },
        { provide: ToastService, useValue: { success: jest.fn(), info: jest.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('loads account preferences and saves only the changed field', async () => {
    const view: HTMLElement = fixture.nativeElement;
    expect(view.querySelector<HTMLSelectElement>('#preferred-language')?.value).toBe('en');
    expect(view.querySelector<HTMLInputElement>('#autosave')?.checked).toBe(false);
    expect(view.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

    component.preferences.operatingPoint = 'enhanced';
    appSettings.save.mockResolvedValueOnce({ ...remote, batchDefaults: { language: 'en', operatingPoint: 'enhanced' } });
    await component.onSave();

    expect(appSettings.save).toHaveBeenCalledWith({ operatingPoint: 'enhanced' });
    expect(component.hasChanges).toBe(false);
  });

  it('stages a reset until the user saves', async () => {
    component.onReset();
    expect(appSettings.save).not.toHaveBeenCalled();
    expect(component.preferences.language).toBe('es');
    expect(component.preferences.autosaveEnabled).toBe(true);
    expect(component.hasChanges).toBe(true);

    await component.onSave();
    expect(appSettings.save).toHaveBeenCalledWith({ language: 'es', autosaveEnabled: true });
  });

  it('keeps the draft available when the server cannot save', async () => {
    appSettings.save.mockRejectedValueOnce(new Error('API unavailable'));
    component.preferences.operatingPoint = 'enhanced';
    await component.onSave();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('volver a intentarlo');
    expect(component.preferences.operatingPoint).toBe('enhanced');
    expect(component.hasChanges).toBe(true);
  });

  it('imports only after consent and does not overwrite settings saved from another device', async () => {
    const local = { language: 'es', operatingPoint: 'enhanced', autosaveEnabled: true };
    appSettings.accountSettings.mockReturnValue({ ...remote, configured: false });
    appSettings.legacyPreferences.mockReturnValue(local);
    const firstOpen = TestBed.createComponent(Settings);
    const firstSettings = firstOpen.componentInstance;
    expect(firstSettings.offerImport()).toBe(true);
    expect(appSettings.save).not.toHaveBeenCalled();
    await firstSettings.importLegacy();
    expect(appSettings.save).not.toHaveBeenCalled();
    expect(firstSettings.offerImport()).toBe(false);

    const secondOpen = TestBed.createComponent(Settings);
    appSettings.refresh.mockReturnValueOnce(of({ ...remote, configured: false }));
    await secondOpen.componentInstance.importLegacy();
    expect(appSettings.save).toHaveBeenCalledWith(local);
  });
});
