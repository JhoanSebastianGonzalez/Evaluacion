import {
  FORM_DEFAULT,
  validateDestination,
  type DestinationValues,
} from '../application/destination';

describe('Reglas de inscripción', () => {
  const valid: DestinationValues = {
    ...FORM_DEFAULT,
    entidadCodigo: '0101',
    tipoCuenta: 'AHORROS',
    tipoDocumento: 'CC',
    numeroDocumento: '001234567',
    numeroCuenta: '00000123456',
    nombreTitular: 'Fábrica Ñandú S.A. & Cía.',
    claveDinamica: '000123',
  };
  it('mantiene los ceros iniciales y admite la escritura local', () => {
    expect(validateDestination(valid)).toEqual({});
  });
  it('aplica de manera distinta CC, CE, NIT y pasaporte', () => {
    expect(
      validateDestination({ ...valid, numeroDocumento: 'A123456' }).numeroDocumento,
    ).toBeDefined();
    expect(
      validateDestination({ ...valid, tipoDocumento: 'CE', numeroDocumento: 'A12345' }),
    ).toEqual({});
    expect(
      validateDestination({ ...valid, tipoDocumento: 'NIT', numeroDocumento: '123456789-0' }),
    ).toEqual({});
    expect(
      validateDestination({ ...valid, tipoDocumento: 'NIT', numeroDocumento: '1234567890' })
        .numeroDocumento,
    ).toBeDefined();
    expect(
      validateDestination({ ...valid, tipoDocumento: 'PP', numeroDocumento: 'B1234' }),
    ).toEqual({});
  });
  it('indica los campos que deben corregirse', () => {
    expect(
      Object.keys(
        validateDestination({
          ...valid,
          numeroCuenta: '123',
          nombreTitular: '<x>',
          claveDinamica: '12a45',
        }),
      ),
    ).toEqual(['numeroCuenta', 'nombreTitular', 'claveDinamica']);
  });
});
