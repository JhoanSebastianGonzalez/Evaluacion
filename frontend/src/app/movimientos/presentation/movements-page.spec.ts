import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { MOVEMENTS_GATEWAY, type MovementPage } from '../application/movements';
import { MovementsPage } from './movements-page';

const sample: MovementPage = {
  elementos: [
    {
      id: 'm-1',
      fechaOperacion: '2026-10-31T18:45:00-05:00',
      tipo: 'DEBITO',
      monto: '123456.00',
      referencia: 'COM-0000001',
      descripcion: 'Comisión recaudo lote',
    },
  ],
  pagina: 1,
  limite: 100,
  totalElementos: 50000,
  corte: { estado: 'COMPLETA', hasta: '2026-10-31T18:45:00-05:00', disponibleDesde: null },
};

describe('Consulta de movimientos', () => {
  let fixture: ComponentFixture<MovementsPage>;
  let response: Subject<MovementPage>;
  const query = vi.fn();

  beforeEach(() => {
    response = new Subject();
    query.mockReset().mockReturnValue(response);
    TestBed.configureTestingModule({
      imports: [MovementsPage],
      providers: [{ provide: MOVEMENTS_GATEWAY, useValue: { list: query } }],
    });
    fixture = TestBed.createComponent(MovementsPage);
    fixture.detectChanges();
  });

  it('anuncia carga y representa los datos recibidos sin duplicar la página', () => {
    expect(fixture.nativeElement.textContent).toContain('Cargando movimientos');
    response.next(sample);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(fixture.nativeElement.textContent).toContain('COM-0000001');
    expect(fixture.nativeElement.textContent).toContain('18:45');
    expect(query).toHaveBeenCalledWith(
      expect.objectContaining({
        cuenta: '4471',
        fechaDesde: '2026-10-01',
        fechaHasta: '2026-10-31',
        pagina: 1,
        limite: 100,
      }),
    );
  });

  it('presenta vacío consolidado como estado distinto del cierre', () => {
    response.next({ ...sample, elementos: [], totalElementos: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No encontramos movimientos');
    expect(fixture.nativeElement.textContent).not.toContain('En cierre contable');
  });

  it('explica un corte parcial aun cuando no devuelve movimientos', () => {
    response.next({
      ...sample,
      elementos: [],
      totalElementos: 0,
      corte: {
        estado: 'EN_CIERRE',
        hasta: '2026-10-30T23:59:59-05:00',
        disponibleDesde: '2026-11-01T00:30:00-05:00',
      },
    });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('En cierre contable');
    expect(fixture.nativeElement.textContent).not.toContain('No encontramos movimientos');
  });

  it('orienta tras un error y permite reintentar la consulta', () => {
    response.error({ status: 503, error: { codigo: 'CORE_NO_DISPONIBLE' } });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain(
      'El servicio de movimientos no está disponible',
    );
    query.mockReturnValue(of(sample));
    fixture.nativeElement.querySelector('[data-testid="retry-movements"]').click();
    fixture.detectChanges();
    expect(query).toHaveBeenCalledTimes(2);
    expect(fixture.nativeElement.textContent).toContain('COM-0000001');
  });

  it('cambia de cuenta sin aceptar datos de la petición anterior', () => {
    const latest = new Subject<MovementPage>();
    query.mockReturnValue(latest);
    const select: HTMLSelectElement = fixture.nativeElement.querySelector('select');
    select.value = '9003';
    select.dispatchEvent(new Event('change'));
    response.next(sample);
    latest.next({ ...sample, elementos: [], totalElementos: 0 });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).not.toContain('COM-0000001');
    expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ cuenta: '9003', pagina: 1 }));
  });

  it('mantiene el control de página encima de la tabla y con foco mientras carga', () => {
    response.next(sample);
    fixture.detectChanges();
    const dom: HTMLElement = fixture.nativeElement;
    const next = [...dom.querySelectorAll('button')].find(
      (button) => button.textContent?.trim() === 'Siguiente',
    )!;
    const table = dom.querySelector('[data-testid="movement-table"]')!;
    expect(next.compareDocumentPosition(table) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const nextPage = new Subject<MovementPage>();
    query.mockReturnValue(nextPage);
    next.focus();
    next.click();
    fixture.detectChanges();
    expect(next.isConnected).toBe(true);
    expect(document.activeElement).toBe(next);
    expect(next.getAttribute('aria-disabled')).toBe('true');
    expect(query).toHaveBeenLastCalledWith(expect.objectContaining({ pagina: 2 }));
    nextPage.next({ ...sample, pagina: 2 });
    fixture.detectChanges();
    expect(next.getAttribute('aria-disabled')).toBeNull();
    expect(dom.textContent).toContain('Página 2 de 500');
  });
  it('espera el debounce y solo solicita la última búsqueda válida', () => {
    vi.useFakeTimers();
    try {
      query.mockReturnValue(of(sample));
      const input: HTMLInputElement = fixture.nativeElement.querySelector('input[type="search"]');
      const type = (value: string) => {
        input.value = value;
        input.dispatchEvent(new Event('input'));
      };
      type('RE');
      vi.advanceTimersByTime(500);
      expect(query).toHaveBeenCalledTimes(1);
      type('REC');
      vi.advanceTimersByTime(150);
      type('REC-0000');
      vi.advanceTimersByTime(299);
      expect(query).toHaveBeenCalledTimes(1);
      vi.advanceTimersByTime(1);
      expect(query).toHaveBeenCalledTimes(2);
      expect(query).toHaveBeenLastCalledWith(
        expect.objectContaining({ texto: 'REC-0000', pagina: 1 }),
      );
    } finally {
      vi.useRealTimers();
    }
  });
  it('mantiene la expiración en un estado recuperable de sesión', () => {
    query.mockReturnValue(throwError(() => ({ status: 401 })));
    fixture.componentInstance.reload();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('a[href="/ingreso"]')).not.toBeNull();
  });
});
