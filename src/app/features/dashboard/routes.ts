import { Routes } from '@angular/router';
import type { TranscriptionDetail } from './pages/transcription-detail/transcription-detail';
import { authGuard } from '../../core/guards/auth/auth.guard';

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
        canDeactivate: [(detail: TranscriptionDetail) => detail.canLeave()],
        loadComponent: () =>
          import('./pages/transcription-detail/transcription-detail').then(m => m.TranscriptionDetail),
      },
      {
        path: 'new',
        loadComponent: () => import('./pages/new-transcription/new-transcription').then((m) => m.NewTranscription),
      },
      {
        path: 'settings',
        loadComponent: () => import('./pages/settings/settings').then((m) => m.Settings),
      },
      {
        path: 'realtime',
        loadComponent: () => import('./pages/realtime/realtime').then((m) => m.Realtime),
      },
      {
        path: 'profile',
        loadComponent: () => import('./pages/profile/profile').then((m) => m.Profile),
      }
    ]
  }
];
