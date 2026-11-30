import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import type { Observable } from 'rxjs';
import { SessionService } from '../../session/application/session-service';
import { initialMovementQuery } from '../application/movements';
import { HttpMovementsGateway } from './http-movements-gateway';

describe('Adaptador HTTP de movimientos', () => {
  let gateway: HttpMovementsGateway;
  let http: HttpTestingController;
  const movements = '/api/v1/cuentas/4471/movimientos';

  beforeEach(() => {
    vi.useFakeTimers();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: SessionService,
          useValue: { authorize: <T>(fn: (token: string) => Observable<T>) => fn('token-prueba') },
        },
      ],
    });
    gateway = TestBed.inject(HttpMovementsGateway);
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    http.verify();
    vi.useRealTimers();
  });

  it('respeta la espera del 429 y hace un único reintento', () => {
    const error = vi.fn();
    gateway.list(initialMovementQuery()).subscribe({ error });
    const predicate = (request: { url: string }) => request.url === movements;
    const first = http.expectOne(predicate);
    expect(first.request.headers.get('Authorization')).toBe('Bearer token-prueba');
    expect(first.request.params.get('limite')).toBe('100');
    first.flush(
      { codigo: 'LIMITE_SIMULTANEIDAD' },
      { status: 429, statusText: 'Too Many Requests', headers: { 'Retry-After': '2' } },
    );
    vi.advanceTimersByTime(1999);
    http.expectNone(predicate);
    vi.advanceTimersByTime(1);
    http.expectOne(predicate).flush({}, { status: 429, statusText: 'Too Many Requests' });
    vi.advanceTimersByTime(3000);
    http.expectNone(predicate);
    expect(error).toHaveBeenCalledOnce();
  });

  it('cancela el reintento pendiente si se cambia la búsqueda', () => {
    const subscription = gateway.list(initialMovementQuery()).subscribe();
    http
      .expectOne((request) => request.url === movements)
      .flush(
        {},
        {
          status: 429,
          statusText: 'Too Many Requests',
          headers: { 'Retry-After': '1' },
        },
      );
    subscription.unsubscribe();
    vi.advanceTimersByTime(1500);
    http.expectNone((request) => request.url === movements);
  });
});
