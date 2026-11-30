export interface DestinationValues {
  entidadCodigo: string;
  tipoCuenta: string;
  numeroCuenta: string;
  tipoDocumento: string;
  numeroDocumento: string;
  nombreTitular: string;
  alias: string;
  claveDinamica: string;
}

export type DestinationField = keyof DestinationValues;
export type DestinationErrors = Partial<Record<DestinationField, string>>;
export const BANKS = [
  { code: '0101', name: 'Banco Andino de Fomento' },
  { code: '0102', name: 'Banco del Pacífico Austral' },
  { code: '0103', name: 'Banco Cafetero Unido' },
  { code: '0104', name: 'Banco Sabana Comercial' },
  { code: '0105', name: 'Banco Ribereño' },
  { code: '0106', name: 'Banco Llanero de Crédito' },
  { code: '0107', name: 'Banco Caribe Mercantil' },
  { code: '0108', name: 'Corporación Financiera Altiplano' },
  { code: '0109', name: 'Cooperativa Financiera Cordillera' },
  { code: '0110', name: 'Banco Digital Nova' },
  { code: '0111', name: 'Banco Agrario del Sur' },
  { code: '0112', name: 'Compañía de Financiamiento Meridiano' },
] as const;

const DOCUMENT_RULES: Record<string, [RegExp, string]> = {
  CC: [/^\d{6,10}$/, 'Escribe de 6 a 10 dígitos para la cédula de ciudadanía.'],
  CE: [/^[a-z0-9]{6,12}$/i, 'Escribe de 6 a 12 letras o números para la cédula de extranjería.'],
  NIT: [
    /^\d{9}-\d$/,
    'Escribe 9 dígitos, un guion y el dígito de verificación (por ejemplo, 123456789-0).',
  ],
  PP: [/^[a-z0-9]{5,12}$/i, 'Escribe de 5 a 12 letras o números para el pasaporte.'],
};

export function documentHint(type: string): string {
  return Object.hasOwn(DOCUMENT_RULES, type)
    ? DOCUMENT_RULES[type][1]
    : 'Elige el tipo de documento para ver el formato.';
}

export function validateDestination(values: DestinationValues): DestinationErrors {
  const errors: DestinationErrors = {};
  if (!BANKS.some(({ code }) => code === values.entidadCodigo))
    errors.entidadCodigo = 'Elige una entidad del catálogo.';
  if (values.tipoCuenta !== 'AHORROS' && values.tipoCuenta !== 'CORRIENTE')
    errors.tipoCuenta = 'Elige Ahorros o Corriente.';
  if (!/^\d{6,17}$/.test(values.numeroCuenta.trim()))
    errors.numeroCuenta = 'Escribe de 6 a 17 dígitos, sin espacios ni separadores.';
  if (!Object.hasOwn(DOCUMENT_RULES, values.tipoDocumento))
    errors.tipoDocumento = 'Elige el tipo de documento del titular.';
  const document = Object.hasOwn(DOCUMENT_RULES, values.tipoDocumento)
    ? DOCUMENT_RULES[values.tipoDocumento]
    : undefined;
  if (document && !document[0].test(values.numeroDocumento.trim()))
    errors.numeroDocumento = document[1];
  const name = values.nombreTitular.trim();
  if (!/^[\p{L}\p{M}\d .,\x26-]{3,80}$/u.test(name)) {
    errors.nombreTitular =
      'Escribe de 3 a 80 caracteres: letras, números, espacios o los signos . , & -.';
  }
  if (!/^\d{6}$/.test(values.claveDinamica))
    errors.claveDinamica = 'Escribe los 6 dígitos de una clave dinámica vigente.';
  return errors;
}

export function filterBanks(text: string) {
  const normalize = (value: string) =>
    value.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const token = normalize(text);
  return BANKS.filter((bank) => normalize(bank.name).includes(token));
}
