import { TestBed } from '@angular/core/testing';
import { EMPTY, of, Subject, throwError } from 'rxjs';
import { SessionService } from './session-service';
import { SESSION_GATEWAY, type RenewalResponse } from './session-gateway';

describe('Renovación de sesión', () => {
  const renew = vi.fn();
  let session: SessionService;

  beforeEach(() => {
    renew.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: SESSION_GATEWAY, useValue: { renew } }],
    });
    session = TestBed.inject(SessionService);
  });

  it('agrupa dos respuestas 401 del mismo token y reintenta exactamente una vez ambas operaciones', () => {
    const refresh = new Subject<RenewalResponse>();
    renew
      .mockReturnValueOnce(of({ tokenAcceso: 'inicial', expiraEn: 300 }))
      .mockReturnValueOnce(refresh);
    session.ensureIdentity().subscribe();
    const output: string[] = [];
    const operation = (token: string) =>
      token === 'inicial'
        ? throwError(() => ({ status: 401, error: { codigo: 'TOKEN_EXPIRADO' } }))
        : of(token);
    session.authorize(operation).subscribe((value) => output.push(value));
    session.authorize(operation).subscribe((value) => output.push(value));
    expect(renew).toHaveBeenCalledTimes(2); // inicio + una renovación agrupada
    refresh.next({ tokenAcceso: 'nuevo', expiraEn: 300 });
    refresh.complete();
    expect(output).toEqual(['nuevo', 'nuevo']);
  });

  it('no trata un 503 como una pérdida definitiva del borrador', () => {
    const invalidated = vi.fn();
    session.onInvalidation(invalidated);
    renew.mockReturnValue(throwError(() => ({ status: 503 })));
    const reported = vi.fn();
    session.ensureIdentity().subscribe({ error: reported });
    expect(reported).toHaveBeenCalledWith({ status: 503 });
    expect(invalidated).not.toHaveBeenCalled();
    expect(session.state()).toBe('unknown');
  });

  it('invalida una renovación pendiente cuando termina el turno', () => {
    const refresh = new Subject<RenewalResponse>();
    const error = vi.fn();
    const restored = vi.fn();
    renew.mockReturnValue(refresh);
    session.ensureIdentity().subscribe({ next: restored, error });
    session.signOut();
    refresh.next({ tokenAcceso: 'tardio', expiraEn: 300 });
    refresh.complete();
    expect(error).toHaveBeenCalled();
    expect(restored).not.toHaveBeenCalled();
    expect(session.state()).toBe('expired');
  });

  it('no renueva una segunda vez si la repetición de la operación también falla', () => {
    renew
      .mockReturnValueOnce(of({ tokenAcceso: 'primero', expiraEn: 300 }))
      .mockReturnValueOnce(of({ tokenAcceso: 'segundo', expiraEn: 300 }))
      .mockReturnValue(EMPTY);
    const rejected = { status: 401, error: { codigo: 'TOKEN_EXPIRADO' } };
    const operation = vi.fn().mockReturnValue(throwError(() => rejected));
    const error = vi.fn();
    session.authorize(operation).subscribe({ error });
    expect(renew).toHaveBeenCalledTimes(2);
    expect(operation).toHaveBeenCalledTimes(2);
    expect(error).toHaveBeenCalledWith(rejected);
    expect(session.state()).toBe('expired');
  });
});
