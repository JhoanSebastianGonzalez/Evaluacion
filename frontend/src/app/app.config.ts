import { registerLocaleData } from '@angular/common';
import localeEsCo from '@angular/common/locales/es-CO';
import { provideHttpClient, withFetch } from '@angular/common/http';
import { ApplicationConfig, LOCALE_ID, provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideRouter } from '@angular/router';
import { routes } from './app.routes';
import { MOVEMENTS_GATEWAY } from './movimientos/application/movements';
import { HttpMovementsGateway } from './movimientos/data-access/http-movements-gateway';
import { SESSION_GATEWAY } from './session/application/session-gateway';
import { HttpSessionGateway } from './session/data-access/http-session-gateway';

registerLocaleData(localeEsCo);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes),
    provideHttpClient(withFetch()),
    { provide: LOCALE_ID, useValue: 'es-CO' },
    { provide: SESSION_GATEWAY, useExisting: HttpSessionGateway },
    { provide: MOVEMENTS_GATEWAY, useExisting: HttpMovementsGateway },
  ],
};

