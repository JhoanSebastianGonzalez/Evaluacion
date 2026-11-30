import { DestroyRef, Injectable, inject, signal } from '@angular/core';
import {
  catchError,
  defer,
  finalize,
  from,
  lastValueFrom,
  map,
  Observable,
  of,
  shareReplay,
  switchMap,
  throwError,
} from 'rxjs';
import { SESSION_GATEWAY, type RenewalResponse, type SessionIdentity } from './session-gateway';

type SessionState = 'unknown' | 'active' | 'expired';
interface ActiveSession {
  token: string;
  expiresAt: number;
  identity: SessionIdentity | null;
}

export function errorStatus(error: unknown): number | undefined {
  return typeof error === 'object' &&
    error !== null &&
    'status' in error &&
    typeof error.status === 'number'
    ? error.status
    : undefined;
}

function decodeIdentity(token: string): SessionIdentity | null {
  try {
    const segment = token.split('.')[1]?.replace(/-/g, '+').replace(/_/g, '/');
    if (!segment) return null;
    const value = JSON.parse(atob(segment)) as Partial<SessionIdentity>;
    if (
      typeof value.sid !== 'string' ||
      !value.sid ||
      value.sid.length > 128 ||
      typeof value.draftKey !== 'string' ||
      !/^[a-zA-Z0-9_-]{43}$/.test(value.draftKey)
    )
      return null;
    return { sid: value.sid, draftKey: value.draftKey };
  } catch {
    return null;
  }
}

export class ExpiredSessionError {
  readonly status = 401;
}

@Injectable({ providedIn: 'root' })
export class SessionService {
  private readonly gateway = inject(SESSION_GATEWAY);
  private readonly destroyRef = inject(DestroyRef);
  private readonly session = signal<ActiveSession | null>(null);
  private readonly stateValue = signal<SessionState>('unknown');
  private readonly invalidations = signal(0);
  private readonly invalidationHandlers = new Set<() => void>();
  private inFlight?: Observable<ActiveSession>;
  private idleTimer?: ReturnType<typeof setTimeout>;
  private channel?: BroadcastChannel;
  private generation = 0;
  readonly state = this.stateValue.asReadonly();
  readonly invalidationCount = this.invalidations.asReadonly();

  constructor() {
    // Single-flight in this instance. Web Locks is used separately across same-origin tabs.
    if (typeof BroadcastChannel !== 'undefined') {
      try {
        this.channel = new BroadcastChannel('portal-empresas-session');
        this.channel.onmessage = ({ data }: MessageEvent<unknown>) => {
          if (data === 'end') this.expire();
        };
      } catch {
        /* The cookie and server still terminate the session. */
      }
    }
    this.destroyRef.onDestroy(() => {
      this.channel?.close();
      clearTimeout(this.idleTimer);
    });
  }

  ensureIdentity(): Observable<SessionIdentity | null> {
    return this.obtain().pipe(map((value) => value.identity));
  }

  /** Replay only once, with the same operation closure (and the same idempotency key for writes). */
  authorize<T>(operation: (token: string) => Observable<T>): Observable<T> {
    return this.obtain().pipe(
      switchMap((active) =>
        operation(active.token).pipe(
          catchError((error: unknown) => {
            if (!this.isExpiredAccess(error)) {
              if (errorStatus(error) === 401) this.expire();
              return throwError(() => error);
            }
            return this.obtain(active.token).pipe(
              switchMap((next) =>
                operation(next.token).pipe(
                  catchError((retryError: unknown) => {
                    if (errorStatus(retryError) === 401) this.expire();
                    return throwError(() => retryError);
                  }),
                ),
              ),
            );
          }),
        ),
      ),
    );
  }

  onInvalidation(handler: () => void): () => void {
    this.invalidationHandlers.add(handler);
    return () => this.invalidationHandlers.delete(handler);
  }

  noteActivity(): void {
    if (this.stateValue() !== 'active') return;
    clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.expire(), 900_000);
  }

  signOut(): void {
    this.expire();
    this.channel?.postMessage('end');
  }

  private isExpiredAccess(error: unknown): boolean {
    if (errorStatus(error) !== 401 || !error || typeof error !== 'object' || !('error' in error))
      return false;
    const body = error.error;
    return (
      typeof body === 'object' &&
      body !== null &&
      'codigo' in body &&
      body.codigo === 'TOKEN_EXPIRADO'
    );
  }

  private obtain(rejected?: string): Observable<ActiveSession> {
    return defer(() => {
      if (this.stateValue() === 'expired') return throwError(() => new ExpiredSessionError());
      const current = this.session();
      if (current && current.token !== rejected && current.expiresAt > Date.now())
        return of(current);
      if (this.inFlight) return this.inFlight;
      const generation = this.generation;
      const flight = this.renewExclusively(generation).pipe(
        map((response) => {
          if (generation !== this.generation) throw new ExpiredSessionError();
          const nextIdentity = decodeIdentity(response.tokenAcceso);
          if (current?.identity && current.identity.sid !== nextIdentity?.sid) {
            this.expire();
            throw new ExpiredSessionError();
          }
          const active = {
            token: response.tokenAcceso,
            // Small margin, independent of wall clock skew with the server.
            expiresAt: Date.now() + Math.max(0, response.expiraEn - 5) * 1000,
            identity: nextIdentity,
          };
          // Clear before emitting: a synchronous rejection may start another renewal during delivery.
          if (this.inFlight === flight) this.inFlight = undefined;
          this.session.set(active);
          this.stateValue.set('active');
          this.noteActivity();
          return active;
        }),
        catchError((error: unknown) => {
          // Transport and 5xx failures are recoverable; preserve the sealed draft.
          if (errorStatus(error) === 401 && generation === this.generation) this.expire();
          return throwError(() => error);
        }),
        finalize(() => {
          if (this.inFlight === flight) this.inFlight = undefined;
        }),
        shareReplay({ bufferSize: 1, refCount: false }),
      );
      this.inFlight = flight;
      return flight;
    });
  }

  private renewExclusively(generation: number): Observable<RenewalResponse> {
    return defer(() => {
      const renew = () =>
        generation === this.generation
          ? this.gateway.renew()
          : throwError(() => new ExpiredSessionError());
      const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
      return locks
        ? from(
            (async () =>
              await locks.request('portal-empresas-renew', () => lastValueFrom(renew())))(),
          )
        : renew();
    });
  }

  private expire(): void {
    ++this.generation;
    this.inFlight = undefined;
    this.session.set(null);
    this.stateValue.set('expired');
    this.invalidations.update((value) => value + 1);
    clearTimeout(this.idleTimer);
    for (const handler of this.invalidationHandlers) handler();
  }
}
