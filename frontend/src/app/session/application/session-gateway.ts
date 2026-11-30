import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

export interface RenewalResponse {
  tokenAcceso: string;
  expiraEn: number;
}

export interface SessionGateway {
  renew(): Observable<RenewalResponse>;
}

export interface SessionIdentity {
  sid: string;
  draftKey: string;
}

export const SESSION_GATEWAY = new InjectionToken<SessionGateway>('SESSION_GATEWAY');
