import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of, Subject, throwError } from 'rxjs';
import { signal } from '@angular/core';
import { FORM_DEFAULT, toDraftValues } from '../application/destination';
import type { DestinationValues } from '../domain/destination';
import { Enrollment } from '../application/enrollment';
import { EnrollmentPage } from './enrollment-page';

type FormElement = HTMLInputElement | HTMLSelectElement;

describe('Formulario de inscripción', () => {
  const restore = vi.fn();
  const update = vi.fn();
  const submit = vi.fn();
  const clearDraft = vi.fn();
  const valid: DestinationValues = {
    entidadCodigo: '0101',
    tipoCuenta: 'AHORROS',
    numeroCuenta: '0000123456',
    tipoDocumento: 'CC',
    numeroDocumento: '001234567',
    nombreTitular: 'Ñandú S.A.',
    alias: 'Proveedor de prueba',
    claveDinamica: '000123',
  };

  function mount(): ComponentFixture<EnrollmentPage> {
    const fixture = TestBed.createComponent(EnrollmentPage);
    fixture.detectChanges();
    return fixture;
  }

  function field(
    fixture: ComponentFixture<EnrollmentPage>,
    name: keyof DestinationValues,
  ): FormElement {
    return fixture.nativeElement.querySelector('#dest-' + name) as FormElement;
  }

  function enter(
    fixture: ComponentFixture<EnrollmentPage>,
    data: Partial<DestinationValues>,
  ): void {
    for (const name of Object.keys(data) as (keyof DestinationValues)[]) {
      const input = field(fixture, name);
      if (name === 'entidadCodigo') {
        input.dispatchEvent(new Event('focus'));
        fixture.detectChanges();
        fixture.nativeElement.querySelector('#bank-option-' + data[name]).click();
        fixture.detectChanges();
        continue;
      }
      input.value = data[name] ?? '';
      input.dispatchEvent(new Event(input.tagName === 'SELECT' ? 'change' : 'input'));
    }
    fixture.detectChanges();
  }

  function send(fixture: ComponentFixture<EnrollmentPage>): void {
    fixture.nativeElement
      .querySelector('form')
      .dispatchEvent(new Event('submit', { cancelable: true }));
    fixture.detectChanges();
  }

  beforeEach(() => {
    restore.mockReset().mockReturnValue(of(null));
    update.mockReset();
    clearDraft.mockReset();
    submit.mockReset();
    TestBed.configureTestingModule({ imports: [EnrollmentPage] });
    TestBed.overrideComponent(EnrollmentPage, {
      set: {
        providers: [
          {
            provide: Enrollment,
            useValue: {
              restore,
              update,
              submit,
              clearDraft,
              draftAvailable: signal(true),
            },
          },
        ],
      },
    });
  });

  it('no envía un formulario inválido y enlaza el error con el campo', () => {
    const fixture = mount();
    enter(fixture, { tipoDocumento: 'NIT', numeroDocumento: '123', numeroCuenta: '100' });
    send(fixture);
    expect(submit).not.toHaveBeenCalled();
    const account = field(fixture, 'numeroCuenta');
    expect(account.getAttribute('aria-invalid')).toBe('true');
    expect(account.getAttribute('aria-describedby')).toContain('error-numero-cuenta');
    expect(fixture.nativeElement.textContent).toContain('9 dígitos, un guion');
  });

  it('recupera los campos de la sesión pero nunca la clave dinámica', () => {
    restore.mockReturnValue(of(toDraftValues(valid)));
    const fixture = mount();
    expect(field(fixture, 'numeroCuenta').value).toBe(valid.numeroCuenta);
    expect(field(fixture, 'nombreTitular').value).toBe(valid.nombreTitular);
    expect(field(fixture, 'alias').value).toBe(valid.alias);
    expect(field(fixture, 'entidadCodigo').value).toBe('Banco Andino de Fomento');
    expect(field(fixture, 'claveDinamica').value).toBe(FORM_DEFAULT.claveDinamica);
    expect(fixture.nativeElement.textContent).toContain('Recuperamos el borrador de esta sesión');
  });

  it('abre las 12 entidades y selecciona por teclado un nombre filtrado sin tildes', () => {
    const fixture = mount();
    const bank = field(fixture, 'entidadCodigo') as HTMLInputElement;
    bank.dispatchEvent(new Event('focus'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="option"]')).toHaveLength(12);
    bank.value = 'pacifico';
    bank.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('[role="option"]')).toHaveLength(1);
    bank.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', cancelable: true }));
    fixture.detectChanges();
    expect(bank.getAttribute('aria-activedescendant')).toBe('bank-option-0102');
    bank.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', cancelable: true }));
    fixture.detectChanges();
    expect(bank.value).toBe('Banco del Pacífico Austral');
    expect(bank.getAttribute('aria-expanded')).toBe('false');
    expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ entidadCodigo: '0102' }));
    expect(submit).not.toHaveBeenCalled();
  });

  it('no acepta nombres fuera del catálogo y permite cerrar las sugerencias con Escape', () => {
    const fixture = mount();
    const bank = field(fixture, 'entidadCodigo') as HTMLInputElement;
    bank.value = 'No existe';
    bank.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('No encontramos entidades');
    bank.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', cancelable: true }));
    fixture.detectChanges();
    expect(bank.getAttribute('aria-expanded')).toBe('false');
    send(fixture);
    expect(bank.getAttribute('aria-invalid')).toBe('true');
    expect(submit).not.toHaveBeenCalled();
  });

  it('impide el doble envío y muestra confirmación', () => {
    const receipt = new Subject();
    submit.mockReturnValue(receipt);
    const fixture = mount();
    enter(fixture, valid);
    send(fixture);
    send(fixture);
    expect(submit).toHaveBeenCalledOnce();
    expect(submit).toHaveBeenCalledWith(valid);
    receipt.next({ id: 'des-1', estado: 'INSCRITA', activaDesde: '2026-10-31T10:00:00-05:00' });
    receipt.complete();
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Cuenta inscrita');
    expect(fixture.nativeElement.textContent).toContain('des-1');
    expect(fixture.nativeElement.querySelector('form')).toBeNull();
  });

  it('muestra la corrección del API en su campo y descarta la clave usada', () => {
    submit.mockReturnValue(
      throwError(() => ({
        status: 422,
        error: {
          codigo: 'DATOS_INVALIDOS',
          campos: [{ campo: 'numeroDocumento', mensaje: 'Verifica el dígito de control.' }],
        },
      })),
    );
    const fixture = mount();
    enter(fixture, valid);
    send(fixture);
    expect(field(fixture, 'numeroDocumento').getAttribute('aria-describedby')).toContain(
      'error-numero-doc',
    );
    expect(fixture.nativeElement.textContent).toContain('Verifica el dígito de control.');
    expect(field(fixture, 'claveDinamica').value).toBe('');
    expect(field(fixture, 'numeroCuenta').value).toBe(valid.numeroCuenta);
  });
});
