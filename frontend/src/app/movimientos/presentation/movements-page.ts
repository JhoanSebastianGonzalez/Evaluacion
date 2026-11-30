import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MovementList } from '../application/movement-list';
import { initialMovementQuery, MOVEMENT_ACCOUNTS } from '../application/movements';

const DAY_MS = 86_400_000;

@Component({
  selector: 'app-movements-page',
  imports: [DatePipe, CurrencyPipe, DecimalPipe],
  providers: [MovementList],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './movements-page.html',
  styleUrl: './movements-page.scss',
})
export class MovementsPage {
  protected readonly list = inject(MovementList);
  protected readonly accounts = MOVEMENT_ACCOUNTS;
  protected readonly quickRanges = [
    { days: 7, label: 'Últimos 7 días' },
    { days: 15, label: 'Últimos 15 días' },
    { days: 31, label: '31 días' },
  ] as const;

  reload(): void {
    this.list.reload();
  }

  protected applyQuickRange(days: number): void {
    const end = this.anchorEnd();
    const start = new Date(Date.parse(end + 'T00:00:00Z') - (days - 1) * DAY_MS)
      .toISOString()
      .slice(0, 10);
    this.list.setDateRange(start, end);
  }

  protected isQuickRange(days: number): boolean {
    const { fechaDesde, fechaHasta } = this.list.filters();
    if (!fechaDesde || !fechaHasta) return false;
    const expectedStart = new Date(Date.parse(fechaHasta + 'T00:00:00Z') - (days - 1) * DAY_MS)
      .toISOString()
      .slice(0, 10);
    return fechaDesde === expectedStart;
  }

  protected resetFilters(): void {
    this.list.resetFilters();
  }

  private anchorEnd(): string {
    const currentEnd = this.list.filters().fechaHasta;
    return /^\d{4}-\d{2}-\d{2}$/.test(currentEnd)
      ? currentEnd
      : initialMovementQuery().fechaHasta;
  }
}
