import { webcrypto } from 'node:crypto';
import { AesDraftVault, VAULT_STORAGE_KEY } from './aes-draft-vault';
import { FORM_DEFAULT, toDraftValues } from '../application/destination';

describe('Borrador cifrado', () => {
  const identity = { sid: 'turno-a', draftKey: 'AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA' };
  const form = {
    ...FORM_DEFAULT,
    numeroCuenta: '000012345678',
    numeroDocumento: '0099887766',
    nombreTitular: 'Proveedor ficticio',
    claveDinamica: '000123',
  };
  const draft = { values: toDraftValues(form), intention: '00000000-0000-4000-8000-000000000001' };

  beforeEach(() => {
    sessionStorage.clear();
    vi.stubGlobal('crypto', webcrypto);
  });

  afterEach(() => {
    sessionStorage.clear();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('recupera durante la misma sesión tras recrear el adaptador sin almacenar secretos en claro', async () => {
    expect(await new AesDraftVault().save(identity, draft)).toBe(true);
    const stored = sessionStorage.getItem(VAULT_STORAGE_KEY);
    expect(stored).not.toBeNull();
    expect(Object.keys(JSON.parse(stored!)).sort()).toEqual(['ciphertext', 'iv']);
    expect(stored).not.toContain(form.numeroCuenta);
    expect(stored).not.toContain(form.numeroDocumento);
    expect(stored).not.toContain(form.nombreTitular);
    expect(stored).not.toContain(identity.draftKey);
    const recovered = await new AesDraftVault().restore(identity);
    expect(recovered).toEqual(draft);
    expect(recovered?.values).not.toHaveProperty('claveDinamica');
  });

  it('otro turno no puede leer el borrador incluso con la misma clave de fixture', async () => {
    const vault = new AesDraftVault();
    await vault.save(identity, draft);
    expect(await vault.restore({ ...identity, sid: 'turno-b' })).toBeNull();
    expect(sessionStorage.getItem(VAULT_STORAGE_KEY)).toBeNull();
  });

  it('no deja revivir una escritura que termina después de limpiar el borrador', async () => {
    const vault = new AesDraftVault();
    const writing = vault.save(identity, draft);
    vault.clear();
    expect(await writing).toBe(false);
    expect(sessionStorage.getItem(VAULT_STORAGE_KEY)).toBeNull();
  });

  it('caduca el borrador pasado el plazo de inactividad', async () => {
    const now = Date.now();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(now);
    const vault = new AesDraftVault();
    await vault.save(identity, draft);
    clock.mockReturnValue(now + 15 * 60 * 1000 + 1);
    expect(await vault.restore(identity)).toBeNull();
  });
});
