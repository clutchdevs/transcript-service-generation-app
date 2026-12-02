import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { Api } from '../../../../core/services/api/api';

import { Realtime } from './realtime';

describe('Realtime', () => {
  let component: Realtime;
  let fixture: ComponentFixture<Realtime>;
  let getConfig: jest.Mock;

  beforeEach(async () => {
    getConfig = jest.fn().mockReturnValue(of({
      success: true, data: { languages: ['es', 'en'], audio: {
        encoding: 'pcm_s16le', channels: 1, sampleRates: [48000], maxChunkBytes: 65536,
      } },
    }));
    await TestBed.configureTestingModule({
      imports: [Realtime],
      providers: [{ provide: Api, useValue: { get: getConfig } }],
    }).compileComponents();

    fixture = TestBed.createComponent(Realtime);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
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
