import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Api } from '../../../../core/services/api/api';
import { Auth } from '../../../../core/services/auth/auth';

import { Realtime } from './realtime';

describe('Realtime', () => {
  let component: Realtime;
  let fixture: ComponentFixture<Realtime>;
  let getConfig: jest.Mock;
  let userId: string;

  function openPage(): void {
    fixture = TestBed.createComponent(Realtime);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    userId = 'owner';
    getConfig = jest.fn().mockReturnValue(of({
      success: true, data: { languages: ['es', 'en'], audio: {
        encoding: 'pcm_s16le', channels: 1, sampleRates: [48000], maxChunkBytes: 65536,
      } },
    }));
    await TestBed.configureTestingModule({
      imports: [Realtime],
      providers: [
        { provide: Api, useValue: { get: getConfig } },
        { provide: Auth, useValue: { user: () => ({ id: userId }), isAuthenticated: () => true } },
      ],
    }).compileComponents();

    openPage();
    await fixture.whenStable();
  });

  afterEach(() => {
    fixture.destroy();
    sessionStorage.clear();
    jest.restoreAllMocks();
  });

  it('restores only confirmed text in the same account and clears it on a new transcription', () => {
    component.language = 'en';
    component.live.final.set(['First.', 'Last.']);
    component.live.partial.set('Unconfirmed');
    fixture.detectChanges();
    fixture.destroy();

    userId = 'other';
    openPage();
    expect(component.text()).toBe('');
    fixture.destroy();
    userId = 'owner';
    openPage();
    expect(component.text()).toBe('First. Last.');
    expect(component.language).toBe('en');
    expect(component.live.partial()).toBe('');
    expect(component.hasUnexportedText()).toBe(true);
    component.reset();
    fixture.destroy();
    openPage();
    expect(component.text()).toBe('');
    expect(component.canLeave()).toBe(true);
  });

  it('keeps the exit warning when a new final arrives during copy and after copying fails', async () => {
    let resolveCopy!: () => void;
    const writeText = jest.fn().mockReturnValueOnce(new Promise<void>(resolve => resolveCopy = resolve))
      .mockRejectedValueOnce(new Error('Clipboard unavailable')).mockResolvedValueOnce(undefined);
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    try {
      component.live.final.set(['Primera.']);
      const copying = component.copy();
      component.live.final.set(['Primera.', 'Última.']);
      resolveCopy();
      await copying;
      expect(component.hasUnexportedText()).toBe(true);
      await component.copy();
      const event = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      const decision = component.canLeave();
      component.finishLeave(false);
      await expect(decision).resolves.toBe(false);

      await component.copy();
      expect(writeText).toHaveBeenLastCalledWith('Primera. Última.');
      expect(component.canLeave()).toBe(true);
      component.live.final.update(segments => [...segments, 'Algo más.']);
      expect(component.hasUnexportedText()).toBe(true);
    } finally {
      if (original) Object.defineProperty(navigator, 'clipboard', original);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('waits for the last fragment before navigating and restores it on return', async () => {
    component.live.state.set('live');
    let finish!: () => void;
    jest.spyOn(component.live, 'stop').mockImplementation(() => {
      component.live.state.set('finishing');
      return new Promise(resolve => finish = resolve);
    });
    const decision = component.canLeave();
    const navigating = component.confirmLeave();
    expect(component.leaveOpen()).toBe(true);
    component.live.final.set(['Última palabra.']);
    component.live.state.set('idle');
    finish();
    await navigating;
    await expect(decision).resolves.toBe(true);
    fixture.destroy();
    openPage();
    expect(component.text()).toBe('Última palabra.');
  });

  it('stays on the page to export the result if the tab cannot keep it on exit', async () => {
    jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('Quota'); });
    component.live.state.set('live');
    jest.spyOn(component.live, 'stop').mockImplementation(async () => {
      component.live.final.set(['Texto pendiente.']);
      component.live.state.set('idle');
    });
    const decision = component.canLeave();
    await component.confirmLeave();
    await expect(decision).resolves.toBe(false);
    expect(component.savedInTab()).toBe(false);
    expect(component.text()).toBe('Texto pendiente.');
    expect(component.hasUnexportedText()).toBe(true);
  });

  it('does not offer recording when the backend has the live relay disabled', async () => {
    await fixture.whenStable();
    getConfig.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    await component.reload();
    fixture.detectChanges();

    expect(component.live.config()).toBeNull();
    expect(fixture.nativeElement.textContent).toContain('todavía no está habilitada');
    expect(fixture.nativeElement.textContent).not.toContain('Iniciar micrófono');
  });
});
