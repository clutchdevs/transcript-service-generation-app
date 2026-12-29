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
  const originalRevoke = Object.getOwnPropertyDescriptor(URL, 'revokeObjectURL');

  function addRecording(): void {
    component.live.audio.set({ url: 'blob:temp', wav: new Blob(['audio'], { type: 'audio/wav' }) });
  }

  function openPage(): void {
    fixture = TestBed.createComponent(Realtime);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }

  beforeEach(async () => {
    Object.defineProperty(URL, 'revokeObjectURL', { value: jest.fn(), configurable: true });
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
    if (originalRevoke) Object.defineProperty(URL, 'revokeObjectURL', originalRevoke);
    else Reflect.deleteProperty(URL, 'revokeObjectURL');
    jest.restoreAllMocks();
  });

  it('announces recording before starting and waits for the user to activate the microphone', () => {
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Grabar y transcribir');
    expect(fixture.nativeElement.textContent).toContain('40 minutos');
    expect(fixture.nativeElement.querySelector('input[type="checkbox"]')).toBeNull();
    expect(post).not.toHaveBeenCalled();
  });

  it('waits for the account before restoring the text and blocks saving or resuming without audio', async () => {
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
    fixture.detectChanges();
    expect(component.live.missingRecording()).toBe(true);
    expect(component.canSave()).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('Copia o descarga el texto');
    expect(fixture.nativeElement.textContent).not.toContain('Seguir grabando');
    expect(fixture.nativeElement.textContent).not.toContain('Guardar en Mis transcripciones');
    await component.save();
    expect(post).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('realtime.draft.owner')).not.toBeNull();
    component.newSession();
    expect(component.resetOpen()).toBe(true);
    component.reset();
    expect(component.text()).toBe('');
    expect(component.resetOpen()).toBe(false);
  });

  it('does not erase the previous message until Save and start receives its confirmation', async () => {
    component.live.final.set(['Entrevista.']);
    addRecording();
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
    pending.next({ data: { id: 'saved', hasAudio: true } });
    await saving;
    expect(component.text()).toBe('');
    expect(component.live.saved()).toBeNull();
    expect(component.resetOpen()).toBe(false);
  });

  it('retains the recording and retries the same draft after an upload failure', async () => {
    const results = [{ type: 'word' as const, alternatives: [{ content: 'Listo' }], start_time: 1.1, end_time: 1.6 }];
    component.live.restore('Listo', { draftId: crypto.randomUUID(), results, durationSeconds: 2, interrupted: true });
    addRecording();
    fixture.detectChanges();
    post.mockReturnValueOnce(throwError(() => ({ status: 503 })));
    await component.save('new');
    expect(component.saveError()).toBeTruthy();
    expect(component.text()).toBe('Listo');
    const original = JSON.parse(post.mock.calls[0][1].get('draft'));
    fixture.detectChanges();
    expect(component.live.audioUrl()).toBe('blob:temp');
    expect(post.mock.calls[0][1].has('audio')).toBe(true);
    expect(fixture.nativeElement.textContent).not.toContain('Guardar solo texto');
    expect(component.live.interrupted()).toBe(true);
    post.mockReturnValueOnce(of({ data: { id: 'saved', hasAudio: true } }));
    const leaving = component.canLeave();
    await component.save('leave');
    await expect(leaving).resolves.toBe(true);
    expect(JSON.parse(post.mock.calls[1][1].get('draft'))).toMatchObject({ draftId: original.draftId, results });
  });

  it('warns about losing unsaved audio even after the text was exported', async () => {
    addRecording();
    const decision = component.canLeave();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('se perderá el audio temporal');
    component.finishLeave(false);
    await expect(decision).resolves.toBe(false);
    component.live.audio.set(null);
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

  it('stops and returns to review instead of abandoning a new recording on navigation', async () => {
    component.live.state.set('live');
    jest.spyOn(component.live, 'stop').mockImplementation(async () => {
      component.live.final.set(['Última frase.']);
      addRecording();
      component.live.state.set('idle');
    });
    const decision = component.canLeave();
    await component.confirmLeave();
    await expect(decision).resolves.toBe(false);
    expect(component.canSave()).toBe(true);
    expect(component.hasUnsavedAudio()).toBe(true);
    expect(component.text()).toBe('Última frase.');
    expect(post).not.toHaveBeenCalled();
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
