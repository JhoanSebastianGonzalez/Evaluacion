import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of, throwError } from 'rxjs';
import { SessionService } from '../../session/application/session-service';
import type { DestinationValues } from '../domain/destination';
import {
  DESTINATION_VAULT,
  ENROLLMENT_GATEWAY,
  FORM_DEFAULT,
  type DestinationDraft,
} from './destination';
import { Enrollment } from './enrollment';

describe('Intención de inscripción', () => {
  const enroll = vi.fn();
  const clear = vi.fn();
  const save = vi.fn();
  const restore = vi.fn();
  const identity = { sid: 'turno-a', draftKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' };
  const values: DestinationValues = {
    ...FORM_DEFAULT,
    numeroCuenta: '0000123456',
    numeroDocumento: '006789109',
    nombreTitular: 'Proveedor para pruebas',
    claveDinamica: '000123',
  };
  const receipt = { id: 'des-1', estado: 'INSCRITA', activaDesde: '2026-10-31T10:00:00-05:00' };
  let subject: Enrollment;

  beforeEach(async () => {
    enroll.mockReset();
    save.mockReset().mockResolvedValue(true);
    restore.mockReset().mockResolvedValue(null);
    clear.mockReset();
    TestBed.configureTestingModule({
      providers: [
        Enrollment,
        {
          provide: SessionService,
          useValue: { onInvalidation: () => () => {}, ensureIdentity: () => of(identity) },
        },
        { provide: DESTINATION_VAULT, useValue: { restore, save, clear } },
        { provide: ENROLLMENT_GATEWAY, useValue: { enroll } },
      ],
    });
    subject = TestBed.inject(Enrollment);
    await firstValueFrom(subject.restore());
  });

  it('persiste la misma intención para repetir un resultado incierto sin conservar la OTP', async () => {
    enroll.mockReturnValueOnce(throwError(() => ({ status: 0 }))).mockReturnValueOnce(of(receipt));
    subject.update(values);
    await expect(firstValueFrom(subject.submit(values))).rejects.toMatchObject({ status: 0 });
    subject.update({ ...values, claveDinamica: '000124' });
    expect(await firstValueFrom(subject.submit({ ...values, claveDinamica: '000124' }))).toEqual(
      receipt,
    );
    expect(enroll.mock.calls[0][1]).toBe(enroll.mock.calls[1][1]);
    const drafts = save.mock.calls.map((args) => args[1] as DestinationDraft);
    expect(drafts.some((draft) => draft.intention === enroll.mock.calls[0][1])).toBe(true);
    expect(drafts.every((draft) => !('claveDinamica' in draft.values))).toBe(true);
    expect(clear).toHaveBeenCalled();
  });

  it('usa otra intención tras corregir una cuenta con error definitivo', async () => {
    enroll
      .mockReturnValueOnce(throwError(() => ({ status: 422 })))
      .mockReturnValueOnce(of(receipt));
    await expect(firstValueFrom(subject.submit(values))).rejects.toMatchObject({ status: 422 });
    const change = { ...values, numeroCuenta: '0000223456' };
    subject.update(change);
    await firstValueFrom(subject.submit(change));
    expect(enroll.mock.calls[0][1]).not.toBe(enroll.mock.calls[1][1]);
  });
});
