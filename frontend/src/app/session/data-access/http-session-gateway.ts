import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import type { RenewalResponse, SessionGateway } from '../application/session-gateway';

@Injectable({ providedIn: 'root' })
export class HttpSessionGateway implements SessionGateway {
  private readonly http = inject(HttpClient);

  renew() {
    return this.http.post<RenewalResponse>('/api/v1/sesion/renovacion', null, {
      withCredentials: true,
    });
  }
}
