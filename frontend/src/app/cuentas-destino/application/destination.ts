import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';
import type { SessionIdentity } from '../../session/application/session-gateway';
import type { DestinationValues } from '../domain/destination';

export type DraftValues = Omit<DestinationValues, 'claveDinamica'>;

export interface DestinationDraft {
  values: DraftValues;
  intention?: string;
}

export interface DestinationRequest extends Omit<DestinationValues, 'alias'> {
  alias?: string;
}

export interface DestinationReceipt {
  id: string;
  estado: 'INSCRITA' | 'EN_VALIDACION';
  activaDesde: string;
}

export interface EnrollmentGateway {
  enroll(request: DestinationRequest, intention: string): Observable<DestinationReceipt>;
}

export interface DestinationVault {
  restore(identity: SessionIdentity): Promise<DestinationDraft | null>;
  save(identity: SessionIdentity, draft: DestinationDraft): Promise<boolean>;
  clear(): void;
}

export const ENROLLMENT_GATEWAY = new InjectionToken<EnrollmentGateway>('ENROLLMENT_GATEWAY');
export const DESTINATION_VAULT = new InjectionToken<DestinationVault>('DESTINATION_VAULT');

export const FORM_DEFAULT: DestinationValues = {
  entidadCodigo: '',
  tipoCuenta: '',
  numeroCuenta: '',
  tipoDocumento: '',
  numeroDocumento: '',
  nombreTitular: '',
  alias: '',
  claveDinamica: '',
};

export const DRAFT_FIELDS = [
  'entidadCodigo',
  'tipoCuenta',
  'numeroCuenta',
  'tipoDocumento',
  'numeroDocumento',
  'nombreTitular',
  'alias',
] as const satisfies readonly (keyof DraftValues)[];

export function toDraftValues(values: DestinationValues): DraftValues {
  return Object.fromEntries(
    DRAFT_FIELDS.map((field) => [field, values[field]]),
  ) as unknown as DraftValues;
}

export function toDestinationRequest(values: DestinationValues): DestinationRequest {
  return {
    ...values,
    numeroCuenta: values.numeroCuenta.trim(),
    numeroDocumento: values.numeroDocumento.trim(),
    nombreTitular: values.nombreTitular.trim(),
    alias: values.alias.trim() || undefined,
  };
}
