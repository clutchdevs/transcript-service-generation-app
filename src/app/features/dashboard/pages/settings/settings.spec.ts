import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AppSettingsService, DEFAULT_APP_SETTINGS } from '../../../../core/services/app-settings/app-settings';
import { ToastService } from '../../../../core/services/toast/toast';
import { Settings } from './settings';

describe('Settings', () => {
  let fixture: ComponentFixture<Settings>;
  let component: Settings;
  let appSettings: { load: jest.Mock; save: jest.Mock };

  const stored = {
    ...DEFAULT_APP_SETTINGS,
    batchDefaults: { ...DEFAULT_APP_SETTINGS.batchDefaults, language: 'en' },
    editorDefaults: { ...DEFAULT_APP_SETTINGS.editorDefaults, autosaveEnabled: false },
  };

  beforeEach(async () => {
    appSettings = {
      load: jest.fn().mockReturnValue(stored),
      save: jest.fn().mockImplementation(value => value),
    };
    await TestBed.configureTestingModule({
      imports: [Settings],
      providers: [
        { provide: AppSettingsService, useValue: appSettings },
        { provide: ToastService, useValue: { success: jest.fn() } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(Settings);
    component = fixture.componentInstance;
    fixture.detectChanges();
    await fixture.whenStable();
  });

  it('loads the saved preferences and only allows saving changes', () => {
    const view: HTMLElement = fixture.nativeElement;
    expect(view.querySelector<HTMLSelectElement>('#preferred-language')?.value).toBe('en');
    expect(view.querySelector<HTMLInputElement>('#autosave')?.checked).toBe(false);
    expect(view.querySelector<HTMLButtonElement>('button[type="submit"]')?.disabled).toBe(true);

    component.preferences.operatingPoint = 'enhanced';
    component.onSave();

    expect(appSettings.save).toHaveBeenCalledWith({
      ...stored,
      batchDefaults: { ...stored.batchDefaults, operatingPoint: 'enhanced' },
    });
    expect(component.hasChanges).toBe(false);
  });

  it('stages a reset until the user saves', () => {
    component.onReset();
    expect(appSettings.save).not.toHaveBeenCalled();
    expect(component.preferences.language).toBe('es');
    expect(component.preferences.autosaveEnabled).toBe(true);
    expect(component.hasChanges).toBe(true);

    component.onSave();
    expect(appSettings.save).toHaveBeenCalledWith(DEFAULT_APP_SETTINGS);
  });

  it('keeps the draft available when the browser cannot save', () => {
    appSettings.save.mockImplementationOnce(() => { throw new Error('Storage unavailable'); });
    component.preferences.operatingPoint = 'enhanced';
    component.onSave();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]').textContent).toContain('volver a intentarlo');
    expect(component.preferences.operatingPoint).toBe('enhanced');
    expect(component.hasChanges).toBe(true);
  });
});
