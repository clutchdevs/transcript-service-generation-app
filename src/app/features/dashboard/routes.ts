import { inject } from '@angular/core';
import { ResolveFn, Routes } from '@angular/router';
import type { TranscriptionDetail } from './pages/transcription-detail/transcription-detail';
import type { Realtime } from './pages/realtime/realtime';
import { authGuard } from '../../core/guards/auth/auth.guard';
import { AppSettingsService } from '../../core/services/app-settings/app-settings';

const resolvePreferences: ResolveFn<unknown> = () => inject(AppSettingsService).refresh();

export const dashboardRoutes: Routes = [
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/home/home').then((m) => m.Home),
    children: [
      { path: '', redirectTo: 'transcriptions', pathMatch: 'full' },
      {
        path: 'transcriptions',
        loadComponent: () =>
          import('./pages/transcriptions/transcriptions').then(m => m.Transcriptions),
      },
      {
        path: 'transcriptions/:id',
        resolve: { preferences: resolvePreferences },
        canDeactivate: [(detail: TranscriptionDetail) => detail.canLeave()],
        loadComponent: () =>
          import('./pages/transcription-detail/transcription-detail').then(m => m.TranscriptionDetail),
      },
      {
        path: 'new',
        resolve: { preferences: resolvePreferences },
        loadComponent: () => import('./pages/new-transcription/new-transcription').then((m) => m.NewTranscription),
      },
      {
        path: 'settings',
        resolve: { preferences: resolvePreferences },
        loadComponent: () => import('./pages/settings/settings').then((m) => m.Settings),
      },
      {
        path: 'realtime',
        canDeactivate: [(page: Realtime) => page.canLeave()],
        loadComponent: () => import('./pages/realtime/realtime').then((m) => m.Realtime),
      },
      {
        path: 'profile',
        loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile),
      }
    ]
  }
];
