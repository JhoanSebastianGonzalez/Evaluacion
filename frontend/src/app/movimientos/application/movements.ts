import { InjectionToken } from '@angular/core';
import type { Observable } from 'rxjs';

export interface Movement {
  id: string;
  fechaOperacion: string;
  tipo: 'CREDITO' | 'DEBITO';
  monto: string;
  referencia: string;
  descripcion: string;
}

export interface MovementPage {
  elementos: Movement[];
  pagina: number;
  limite: number;
  totalElementos: number;
  corte: {
    estado: 'COMPLETA' | 'EN_CIERRE';
    hasta: string;
    disponibleDesde: string | null;
  };
}

export interface MovementQuery {
  cuenta: string;
  fechaDesde: string;
  fechaHasta: string;
  texto: string;
  pagina: number;
  limite: number;
}

export interface MovementsGateway {
  list(query: MovementQuery): Observable<MovementPage>;
}

export const MOVEMENTS_GATEWAY = new InjectionToken<MovementsGateway>('MOVEMENTS_GATEWAY');
export const MAX_RANGE_DAYS = 31;
export const MOVEMENT_ACCOUNTS = [
  { id: '4471', label: 'xxxx4471 · Recaudadora' },
  { id: '9003', label: 'xxxx9003 · Corriente' },
  { id: '2208', label: 'xxxx2208 · Nómina' },
] as const;

export function initialMovementQuery(): MovementQuery {
  return {
    cuenta: '4471',
    fechaDesde: '2026-10-01',
    fechaHasta: '2026-10-31',
    texto: '',
    pagina: 1,
    limite: 100,
  };
}

function utcDay(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return NaN;
  const time = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : NaN;
}

export function movementQueryIssue(query: MovementQuery): string | null {
  const start = utcDay(query.fechaDesde);
  const end = utcDay(query.fechaHasta);
  if (!Number.isFinite(start) || !Number.isFinite(end))
    return 'Indica ambas fechas para consultar.';
  if (end < start) return 'La fecha inicial no puede ser posterior a la fecha final.';
  if ((end - start) / 86_400_000 + 1 > MAX_RANGE_DAYS)
    return 'El rango máximo es de 31 días, incluidos los extremos.';
  if (query.texto.length === 1 || query.texto.length === 2)
    return 'Escribe al menos 3 caracteres para buscar.';
  return null;
}
