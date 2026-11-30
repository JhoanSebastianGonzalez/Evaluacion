import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { SessionService } from '../../session/application/session-service';
import type {
  DestinationReceipt,
  DestinationRequest,
  EnrollmentGateway,
} from '../application/destination';

@Injectable({ providedIn: 'root' })
export class HttpEnrollmentGateway implements EnrollmentGateway {
  private readonly http = inject(HttpClient);
  private readonly session = inject(SessionService);

  enroll(request: DestinationRequest, intention: string) {
    return this.session.authorize((token) =>
      this.http.post<DestinationReceipt>('/api/v1/cuentas-destino', request, {
        headers: { Authorization: 'Bearer ' + token, 'Idempotency-Key': intention },
      }),
    );
  }
}
