import { CurrencyPipe, DatePipe, DecimalPipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MovementList } from '../application/movement-list';
import { MOVEMENT_ACCOUNTS } from '../application/movements';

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

  reload(): void {
    this.list.reload();
  }
}
