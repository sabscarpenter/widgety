import { Routes } from '@angular/router';
import { adminGuard, loggedInGuard } from './core/auth/auth.guards';
import { closePage } from './core/page-transition';

// canDeactivate: closePage -> the windows of the page close before going to another section
export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
  {
    path: 'dashboard',
    title: 'Dashboard · Widgety',
    canDeactivate: [closePage],
    loadComponent: () => import('./pages/dashboard/dashboard').then((m) => m.DashboardPage),
  },
  {
    path: 'store',
    title: 'Plugin Store · Widgety',
    canDeactivate: [closePage],
    loadComponent: () => import('./pages/store/store').then((m) => m.StorePage),
  },
  {
    path: 'roadmap',
    title: 'Roadmap · Widgety',
    canDeactivate: [closePage],
    loadComponent: () => import('./pages/roadmap/roadmap').then((m) => m.RoadmapPage),
  },
  {
    path: 'admin',
    title: 'Admin · Widgety',
    canActivate: [adminGuard],
    canDeactivate: [closePage],
    loadComponent: () => import('./pages/admin/admin').then((m) => m.AdminPage),
  },
  {
    path: 'profile',
    title: 'Profile · Widgety',
    canActivate: [loggedInGuard],
    canDeactivate: [closePage],
    loadComponent: () => import('./pages/profile/profile').then((m) => m.ProfilePage),
  },
  { path: '**', redirectTo: 'dashboard' },
];
