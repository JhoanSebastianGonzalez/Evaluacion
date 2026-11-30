import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'movimientos' },
  {
    path: 'movimientos',
    title: 'Movimientos | Portal Empresas',
    loadComponent: () => import('./movimientos/presentation/movements-page').then((feature) => feature.MovementsPage),
  },
  { path: '**', redirectTo: 'movimientos' },
];
