import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { retry, throwError, timer } from 'rxjs';
import { SessionService } from '../../session/application/session-service';
import type { MovementPage, MovementQuery, MovementsGateway } from '../application/movements';

@Injectable({ providedIn: 'root' })
export class HttpMovementsGateway implements MovementsGateway {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);

  list(query: MovementQuery) {
    const params: Record<string, string | number> = {
      fechaDesde: query.fechaDesde,
      fechaHasta: query.fechaHasta,
      pagina: query.pagina,
      limite: query.limite,
    };
    if (query.texto) params['texto'] = query.texto;
    return this.session
      .authorize((token) =>
        this.http.get<MovementPage>(
          '/api/v1/cuentas/' + encodeURIComponent(query.cuenta) + '/movimientos',
          { params, headers: { Authorization: 'Bearer ' + token } },
        ),
      )
      .pipe(
        retry({
          count: 1,
          delay: (error: unknown) => {
            if (!(error instanceof HttpErrorResponse) || error.status !== 429)
              return throwError(() => error);
            const after = error.headers.get('Retry-After');
            const seconds = after !== null && /^\d+$/.test(after) ? Number(after) : 1;
            // Do not retry sooner than the server permits or hold a retry indefinitely.
            return seconds <= 10 ? timer(Math.max(1, seconds) * 1000) : throwError(() => error);
          },
        }),
      );
  }
}
