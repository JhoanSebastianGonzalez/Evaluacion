import { DatePipe, DOCUMENT } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { NonNullableFormBuilder, ReactiveFormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { errorStatus } from '../../session/application/session-service';
import {
  FORM_DEFAULT,
  documentHint,
  filterBanks,
  validateDestination,
  type DestinationField,
  type DestinationReceipt,
} from '../application/destination';
import { Enrollment, describeFailure, type EnrollmentFailure } from '../application/enrollment';

@Component({
  selector: 'app-enrollment-page',
  imports: [DatePipe, ReactiveFormsModule],
  providers: [Enrollment],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './enrollment-page.html',
  styleUrl: './enrollment-page.scss',
})
export class EnrollmentPage {
  protected readonly enrollment = inject(Enrollment);
  private readonly document = inject(DOCUMENT);
  private readonly destroy = inject(DestroyRef);
  protected readonly form = inject(NonNullableFormBuilder).group(FORM_DEFAULT);
  protected readonly ready = signal(false);
  protected readonly restoring = signal(false);
  protected readonly restoreFailure = signal<string | null>(null);
  protected readonly saving = signal(false);
  protected readonly failure = signal<EnrollmentFailure | null>(null);
  protected readonly receipt = signal<DestinationReceipt | null>(null);
  protected readonly restored = signal(false);
  protected readonly demoCode = signal<string | null>(null);
  protected readonly bankSearch = signal('');
  protected readonly banks = computed(() => filterBanks(this.bankSearch()));
  private readonly submitted = signal(false);
  private readonly values = signal(this.form.getRawValue());
  private readonly errors = computed(() => validateDestination(this.values()));
  private demoTimer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.form.valueChanges.pipe(takeUntilDestroyed()).subscribe(() => {
      const current = this.form.getRawValue();
      const previous = this.values();
      this.values.set(current);
      const failure = this.failure();
      if (failure) {
        const fields = { ...failure.fields };
        for (const field of Object.keys(fields) as DestinationField[]) {
          if (current[field] !== previous[field]) delete fields[field];
        }
        this.failure.set({ ...failure, fields });
      }
      if (this.ready()) this.enrollment.update(current);
    });
    this.destroy.onDestroy(() => clearTimeout(this.demoTimer));
    this.restore();
  }

  protected restore(): void {
    if (this.restoring() || this.ready()) return;
    this.restoring.set(true);
    this.restoreFailure.set(null);
    this.enrollment
      .restore()
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.restoring.set(false)),
      )
      .subscribe({
        next: (draft) => {
          if (draft) {
            this.form.patchValue(draft, { emitEvent: false });
            this.values.set(this.form.getRawValue());
            this.restored.set(true);
          }
          this.ready.set(true);
        },
        error: (error: unknown) => {
          if (errorStatus(error) !== 401) {
            this.restoreFailure.set(
              'No pudimos comprobar la sesión. Revisa la conexión y vuelve a intentar.',
            );
          } else {
            this.restoreFailure.set('No hay una sesión activa. Ingresa para continuar.');
          }
        },
      });
  }

  protected searchBank(text: string): void {
    this.bankSearch.set(text);
    const selected = this.form.controls.entidadCodigo;
    if (selected.value && !this.banks().some((bank) => bank.code === selected.value))
      selected.setValue('');
  }

  protected fieldError(field: DestinationField): string | undefined {
    return (
      this.failure()?.fields[field] ??
      (this.submitted() || this.form.controls[field].touched ? this.errors()[field] : undefined)
    );
  }

  protected documentHelp(): string {
    return documentHint(this.values().tipoDocumento);
  }

  protected showDemoCode(): void {
    clearTimeout(this.demoTimer);
    this.demoCode.set(String(Math.floor(Date.now() / 60_000) % 1_000_000).padStart(6, '0'));
    this.demoTimer = setTimeout(() => this.demoCode.set(null), 8_000);
  }

  protected clearForm(): void {
    if (this.saving()) return;
    this.enrollment.clearDraft();
    this.form.reset(FORM_DEFAULT, { emitEvent: false });
    this.values.set(FORM_DEFAULT);
    this.bankSearch.set('');
    this.submitted.set(false);
    if (!this.failure()?.blocked) this.failure.set(null);
    this.receipt.set(null);
    this.demoCode.set(null);
    this.restored.set(false);
  }

  protected submit(): void {
    if (!this.ready() || this.saving() || this.failure()?.blocked) return;
    this.submitted.set(true);
    this.form.markAllAsTouched();
    const errors = this.errors();
    const invalid = Object.keys(errors)[0];
    if (invalid) {
      this.failure.set({ message: 'Revisa los campos indicados antes de enviar.', fields: {} });
      this.focus('dest-' + invalid);
      return;
    }
    this.failure.set(null);
    this.demoCode.set(null);
    this.saving.set(true);
    this.enrollment
      .submit(this.form.getRawValue())
      .pipe(
        takeUntilDestroyed(this.destroy),
        finalize(() => this.saving.set(false)),
      )
      .subscribe({
        next: (receipt) => {
          this.form.reset(FORM_DEFAULT, { emitEvent: false });
          this.values.set(FORM_DEFAULT);
          this.submitted.set(false);
          this.restored.set(false);
          this.receipt.set(receipt);
          this.focus('enrollment-result');
        },
        error: (error: unknown) => {
          this.form.controls.claveDinamica.setValue('', { emitEvent: false });
          this.values.set(this.form.getRawValue());
          const issue = describeFailure(error);
          this.failure.set(issue);
          const field = Object.keys(issue.fields)[0];
          if (field) this.focus('dest-' + field);
          else this.focus('enrollment-error');
        },
      });
  }

  private focus(id: string): void {
    const frame = this.document.defaultView?.requestAnimationFrame(() =>
      this.document.getElementById(id)?.focus(),
    );
    if (frame !== undefined)
      this.destroy.onDestroy(() => this.document.defaultView?.cancelAnimationFrame(frame));
  }
}
