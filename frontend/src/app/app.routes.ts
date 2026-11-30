import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'movimientos' },
  {
    path: 'movimientos',
    title: 'Movimientos | Portal Empresas',
    loadComponent: () =>
      import('./movimientos/presentation/movements-page').then((feature) => feature.MovementsPage),
  },
  {
    path: 'cuentas-destino/nueva',
    title: 'Inscribir cuenta destino | Portal Empresas',
    loadComponent: () =>
      import('./cuentas-destino/presentation/enrollment-page').then(
        (feature) => feature.EnrollmentPage,
      ),
  },
  { path: '**', redirectTo: 'movimientos' },
];
