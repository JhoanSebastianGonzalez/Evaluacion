import { DestroyRef, Injectable, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { catchError, EMPTY, map, of, Subject, switchMap, timer } from 'rxjs';
import { errorStatus } from '../../session/application/session-service';
import {
  initialMovementQuery,
  MOVEMENTS_GATEWAY,
  movementQueryIssue,
  type MovementPage,
  type MovementQuery,
} from './movements';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'invalid'; message: string }
  | { kind: 'error'; message: string }
  | { kind: 'expired' }
  | { kind: 'ready'; page: MovementPage };

interface Request {
  query: MovementQuery;
  waitMs: number;
}

@Injectable()
export class MovementList {
  private readonly source = inject(MOVEMENTS_GATEWAY);
  private readonly destroy = inject(DestroyRef);
  private readonly requested = new Subject<Request | null>();
  private readonly current = signal(initialMovementQuery());
  private readonly currentState = signal<LoadState>({ kind: 'loading' });
  private readonly lastPage = signal<MovementPage | null>(null);
  readonly filters = this.current.asReadonly();
  readonly hasCustomFilters = computed(() => {
    const f = this.current();
    const d = initialMovementQuery();
    return (
      f.cuenta !== d.cuenta ||
      f.fechaDesde !== d.fechaDesde ||
      f.fechaHasta !== d.fechaHasta ||
      f.texto.trim() !== ''
    );
  });
  readonly state = this.currentState.asReadonly();
  readonly page = computed(() => {
    const state = this.state();
    return state.kind === 'ready' ? state.page : null;
  });
  readonly pager = computed(() => {
    const page = this.lastPage();
    if (!page || page.totalElementos <= page.limite) return null;
    return { current: page.pagina, total: Math.ceil(page.totalElementos / page.limite) };
  });

  constructor() {
    this.requested
      .pipe(
        switchMap((request) => {
          if (!request) return EMPTY;
          const delay = request.waitMs === 0 ? of(0) : timer(request.waitMs);
          return delay.pipe(
            switchMap(() =>
              this.source.list(request.query).pipe(
                map((page): LoadState => ({ kind: 'ready', page })),
                catchError((error: unknown) => of(this.issue(error))),
              ),
            ),
          );
        }),
        takeUntilDestroyed(this.destroy),
      )
      .subscribe((state) => {
        this.currentState.set(state);
        if (state.kind === 'ready') this.lastPage.set(state.page);
      });
    this.reload();
  }

  change<K extends 'cuenta' | 'fechaDesde' | 'fechaHasta' | 'texto'>(
    key: K,
    value: MovementQuery[K],
  ): void {
    this.lastPage.set(null);
    this.current.update((previous) => ({ ...previous, [key]: value, pagina: 1 }));
    this.reload(key === 'texto' ? 300 : 0);
  }

  setDateRange(fechaDesde: string, fechaHasta: string): void {
    this.lastPage.set(null);
    this.current.update((previous) => ({ ...previous, fechaDesde, fechaHasta, pagina: 1 }));
    this.reload();
  }

  resetFilters(): void {
    this.lastPage.set(null);
    this.current.set(initialMovementQuery());
    this.reload();
  }

  goTo(page: number): void {
    if (
      this.state().kind !== 'ready' ||
      page < 1 ||
      page > (this.pager()?.total ?? 0) ||
      this.filters().pagina === page
    )
      return;
    this.current.update((previous) => ({ ...previous, pagina: page }));
    this.reload();
  }

  reload(waitMs = 0): void {
    const query = { ...this.current(), texto: this.current().texto.trim() };
    const issue = movementQueryIssue(query);
    if (issue) {
      this.requested.next(null);
      this.currentState.set({ kind: 'invalid', message: issue });
      return;
    }
    this.currentState.set({ kind: 'loading' });
    this.requested.next({ query, waitMs });
  }

  private issue(error: unknown): LoadState {
    switch (errorStatus(error)) {
      case 400:
        return {
          kind: 'error',
          message: 'La consulta no es válida. Revisa las fechas y el texto de búsqueda.',
        };
      case 401:
        return { kind: 'expired' };
      case 403:
        return { kind: 'error', message: 'No tienes autorización para consultar esta cuenta.' };
      case 429:
        return {
          kind: 'error',
          message:
            'Hay demasiadas consultas simultáneas. Espera unos segundos y vuelve a intentar.',
        };
      case 503:
        return {
          kind: 'error',
          message:
            'El servicio de movimientos no está disponible. Vuelve a intentar en unos momentos.',
        };
      default:
        return {
          kind: 'error',
          message: 'No se pudo cargar la consulta. Revisa la conexión y vuelve a intentar.',
        };
    }
  }
}
