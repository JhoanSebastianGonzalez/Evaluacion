import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import { catchError, from, map, Observable, of, switchMap, tap, throwError } from 'rxjs';
import type { SessionIdentity } from '../../session/application/session-gateway';
import { SessionService, errorStatus } from '../../session/application/session-service';
import {
  DESTINATION_VAULT,
  ENROLLMENT_GATEWAY,
  FORM_DEFAULT,
  toDestinationRequest,
  toDraftValues,
  type DestinationErrors,
  type DestinationField,
  type DestinationReceipt,
  type DestinationValues,
  type DraftValues,
} from './destination';

export interface EnrollmentFailure {
  message: string;
  fields: DestinationErrors;
  uncertain?: boolean;
  blocked?: boolean;
}

function objectValue(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

export function describeFailure(error: unknown): EnrollmentFailure {
  const body = objectValue(objectValue(error)['error']);
  switch (errorStatus(error)) {
    case 401:
      return { message: 'La sesión terminó. Vuelve al ingreso.', fields: {} };
    case 409:
      return {
        message: 'La cuenta destino ya está inscrita.',
        fields: {
          numeroCuenta: 'Verifica el número de cuenta; esta cuenta ya está inscrita.',
        },
      };
    case 423:
      return {
        message: 'La inscripción se bloqueó. Inicia una sesión nueva para volver a intentar.',
        fields: {},
        blocked: true,
      };
    case 422: {
      if (body['codigo'] === 'CLAVE_DINAMICA_INVALIDA') {
        const attempts = body['intentosRestantes'];
        const suffix = typeof attempts === 'number' ? ' Intentos restantes: ' + attempts + '.' : '';
        const message = 'La clave no es válida o ya venció. Usa una clave nueva.' + suffix;
        return { message, fields: { claveDinamica: message } };
      }
      const fields: DestinationErrors = {};
      if (Array.isArray(body['campos'])) {
        for (const entry of body['campos'] as unknown[]) {
          const field = objectValue(entry);
          const key = field['campo'];
          const message = field['mensaje'];
          if (
            typeof key === 'string' &&
            Object.hasOwn(FORM_DEFAULT, key) &&
            typeof message === 'string'
          ) {
            fields[key as DestinationField] = message.slice(0, 250);
          }
        }
      }
      return { message: 'Corrige los datos indicados y vuelve a intentar.', fields };
    }
    case 429:
      return {
        message: 'Hay demasiadas solicitudes. Espera unos segundos y vuelve a intentar.',
        fields: {},
      };
    default:
      return {
        message:
          'No pudimos confirmar la inscripción. Reintenta sin cambiar los datos para no duplicarla.',
        fields: {},
        uncertain: true,
      };
  }
}

@Injectable()
export class Enrollment {
  private readonly gateway = inject(ENROLLMENT_GATEWAY);
  private readonly vault = inject(DESTINATION_VAULT);
  private readonly session = inject(SessionService);
  private readonly destroy = inject(DestroyRef);
  private identity: SessionIdentity | null = null;
  private intention?: string;
  private draftFingerprint?: string;
  private latestSave = 0;
  private readonly availability = signal(true);
  readonly draftAvailable = this.availability.asReadonly();

  constructor() {
    const unsubscribe = this.session.onInvalidation(() => this.clear());
    this.destroy.onDestroy(unsubscribe);
  }

  restore(): Observable<DraftValues | null> {
    return this.session.ensureIdentity().pipe(
      switchMap((identity) => {
        this.identity = identity;
        this.availability.set(Boolean(identity && typeof crypto !== 'undefined' && crypto.subtle));
        if (!identity) {
          this.clearDraft();
          return of(null);
        }
        return from(this.vault.restore(identity)).pipe(
          map((draft) => {
            if (this.identity !== identity || !draft) return null;
            this.intention = draft.intention;
            this.draftFingerprint = JSON.stringify(draft.values);
            return draft.values;
          }),
        );
      }),
    );
  }

  update(values: DestinationValues): void {
    const fields = toDraftValues(values);
    const fingerprint = JSON.stringify(fields);
    if (fingerprint === this.draftFingerprint) return;
    this.intention = undefined;
    this.draftFingerprint = fingerprint;
    void this.save(fields);
  }

  submit(values: DestinationValues): Observable<DestinationReceipt> {
    const fields = toDraftValues(values);
    this.intention ??= crypto.randomUUID();
    const key = this.intention;
    // Save the recoverable intention before making the write.
    return from(this.save(fields)).pipe(
      switchMap(() => this.gateway.enroll(toDestinationRequest(values), key)),
      tap(() => {
        this.clearDraft();
      }),
      catchError((error: unknown) => {
        if (!describeFailure(error).uncertain) {
          this.intention = undefined;
          if (errorStatus(error) !== 401) void this.save(fields);
        }
        return throwError(() => error);
      }),
    );
  }

  clearDraft(): void {
    ++this.latestSave;
    this.intention = undefined;
    this.draftFingerprint = undefined;
    this.vault.clear();
  }

  private clear(): void {
    this.identity = null;
    this.clearDraft();
  }

  private async save(values: DraftValues): Promise<void> {
    const revision = ++this.latestSave;
    if (!this.identity) return;
    if (!this.intention && Object.values(values).every((value) => !value)) {
      this.vault.clear();
      return;
    }
    const saved = await this.vault.save(this.identity, { values, intention: this.intention });
    if (revision === this.latestSave && !saved) this.availability.set(false);
  }
}
