import { DOCUMENT } from '@angular/common';
import { ChangeDetectionStrategy, Component, DestroyRef, inject, OnInit } from '@angular/core';
import { RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { DESTINATION_VAULT } from './cuentas-destino/application/destination';
import { SessionService } from './session/application/session-service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './app.html',
  styleUrl: './app.scss',
})
export class App implements OnInit {
  protected readonly session = inject(SessionService);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  private readonly vault = inject(DESTINATION_VAULT);

  ngOnInit(): void {
    this.destroy.onDestroy(this.session.onInvalidation(() => this.vault.clear()));
    const browser = this.document.defaultView;
    const verifyHistory = (event: PageTransitionEvent) => {
      if (event.persisted) browser?.location.reload();
    };
    browser?.addEventListener('pageshow', verifyHistory);
    this.destroy.onDestroy(() => browser?.removeEventListener('pageshow', verifyHistory));
    let last = 0;
    const activity = (event: Event) => {
      if (!event.isTrusted || Date.now() - last < 1000) return;
      last = Date.now();
      this.session.noteActivity();
    };
    for (const event of ['pointerdown', 'keydown'])
      this.document.addEventListener(event, activity, { passive: true });
    this.destroy.onDestroy(() => {
      for (const event of ['pointerdown', 'keydown'])
        this.document.removeEventListener(event, activity);
    });
  }

  protected signOut(event: MouseEvent): void {
    event.preventDefault();
    this.session.signOut();
    this.document.defaultView?.location.assign('/ingreso?accion=salir');
  }
}
