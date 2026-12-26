import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { Api } from '../../../../core/services/api/api';
import { Auth } from '../../../../core/services/auth/auth';

import { Realtime } from './realtime';

describe('Realtime', () => {
  let component: Realtime;
  let fixture: ComponentFixture<Realtime>;
  let getConfig: jest.Mock;
  let post: jest.Mock;
  let userId: string;

  function openPage(): void {
    fixture = TestBed.createComponent(Realtime);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    userId = 'owner';
    post = jest.fn();
    getConfig = jest.fn().mockReturnValue(of({
      success: true, data: { history: { recordingRate: 16000, maxRecordingSeconds: 2400 }, languages: ['es', 'en'], audio: {
        encoding: 'pcm_s16le', channels: 1, sampleRates: [48000], maxChunkBytes: 65536,
      } },
    }));
    await TestBed.configureTestingModule({
      imports: [Realtime],
      providers: [
        { provide: Api, useValue: { get: getConfig, post } },
        { provide: Auth, useValue: { user: () => ({ id: userId }), isAuthenticated: () => true, ensureProfile: jest.fn() } },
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

  it('waits for a late account profile before restoring and saving the draft', async () => {
    fixture.destroy();
    sessionStorage.setItem('realtime.draft.owner', JSON.stringify({ text: 'Primera entrevista.' }));
    userId = '';
    const ensure = TestBed.inject(Auth).ensureProfile as jest.Mock;
    ensure.mockImplementationOnce(async () => { await Promise.resolve(); userId = 'owner'; });
    openPage();
    expect(component.live.config()).toBeNull();
    await ensure.mock.results[0].value;
    await fixture.whenStable();
    expect(component.text()).toBe('Primera entrevista.');
    post.mockReturnValueOnce(of({ data: { id: 'saved', hasAudio: false } }));
    await component.save();
    expect(post).toHaveBeenCalledTimes(1);
    expect(component.live.saved()?.id).toBe('saved');
    expect(component.canLeave()).toBe(true);
    expect(sessionStorage.getItem('realtime.draft.owner')).toBeNull();
    component.newSession();
    expect(component.text()).toBe('');
    expect(component.resetOpen()).toBe(false);
  });

  it('does not erase the previous message until Save and start receives its confirmation', async () => {
    component.live.final.set(['Entrevista.']);
    component.newSession();
    expect(component.resetOpen()).toBe(true);
    const pending = new Subject<unknown>();
    post.mockReturnValueOnce(pending);
    const saving = component.save('new');
    await component.save('new');
    component.reset();
    expect(post).toHaveBeenCalledTimes(1);
    expect(component.text()).toBe('Entrevista.');
    expect(component.canLeave()).toBe(false);
    pending.next({ data: { id: 'saved', hasAudio: false } });
    await saving;
    expect(component.text()).toBe('');
    expect(component.live.saved()).toBeNull();
    expect(component.resetOpen()).toBe(false);
  });

  it('retains final timings on reload and retries without creating a different draft', async () => {
    const results = [{ type: 'word' as const, alternatives: [{ content: 'Listo' }], start_time: 1.1, end_time: 1.6 }];
    component.live.restore('Listo', { draftId: crypto.randomUUID(), results, durationSeconds: 2, interrupted: true });
    fixture.detectChanges();
    post.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    await component.save('new');
    expect(component.saveError()).toBeTruthy();
    expect(component.text()).toBe('Listo');
    const original = JSON.parse(post.mock.calls[0][1].get('draft'));
    fixture.destroy();
    openPage();
    await fixture.whenStable();
    expect(component.live.interrupted()).toBe(true);
    post.mockReturnValueOnce(of({ data: { id: 'saved', hasAudio: false } }));
    const leaving = component.canLeave();
    await component.save('leave');
    await expect(leaving).resolves.toBe(true);
    expect(JSON.parse(post.mock.calls[1][1].get('draft'))).toMatchObject({ draftId: original.draftId, results });
  });

  it('warns about losing unsaved audio even after the text was exported', async () => {
    component.live.audioUrl.set('blob:temp');
    const decision = component.canLeave();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('se perderá el audio temporal');
    component.finishLeave(false);
    await expect(decision).resolves.toBe(false);
    component.live.audioUrl.set('');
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
