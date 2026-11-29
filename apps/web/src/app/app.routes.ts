import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard · Widgety',
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.DashboardPage),
  },
  {
    path: 'store',
    title: 'Plugin Store · Widgety',
    loadComponent: () => import('./pages/store/store').then((m) => m.StorePage),
  },
  {
    path: 'roadmap',
    title: 'Roadmap · Widgety',
    loadComponent: () => import('./pages/roadmap/roadmap').then((m) => m.RoadmapPage),
  },
  {
    path: 'admin',
    title: 'Admin · Widgety',
    loadComponent: () => import('./pages/admin/admin').then((m) => m.AdminPage),
  },
  {
    path: 'profile',
    title: 'Profile · Widgety',
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePage),
  },
  { path: '**', redirectTo: 'dashboard' },
];
