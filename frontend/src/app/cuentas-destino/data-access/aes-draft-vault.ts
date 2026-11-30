import { Injectable } from '@angular/core';
import type { SessionIdentity } from '../../session/application/session-gateway';
import {
  DRAFT_FIELDS,
  type DestinationDraft,
  type DestinationVault,
} from '../application/destination';

export const VAULT_STORAGE_KEY = 'portal-empresas:draft:v1';
const MAX_TTL_MS = 15 * 60 * 1000;
const encoder = new TextEncoder();
const decoder = new TextDecoder();

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(value.replace(/-/g, '+').replace(/_/g, '/')), (char) =>
    char.charCodeAt(0),
  );
}

function encodeBytes(bytes: Uint8Array): string {
  return btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function readPayload(text: string): DestinationDraft | null {
  const item: unknown = JSON.parse(text);
  if (
    !isObject(item) ||
    typeof item['savedAt'] !== 'number' ||
    Date.now() - item['savedAt'] > MAX_TTL_MS ||
    item['savedAt'] > Date.now() + 1_000
  )
    return null;
  const draft = item['draft'];
  if (!isObject(draft) || !isObject(draft['values'])) return null;
  const values = draft['values'];
  if (!DRAFT_FIELDS.every((field) => typeof values[field] === 'string')) return null;
  const safe = Object.fromEntries(
    DRAFT_FIELDS.map((field) => [field, values[field]]),
  ) as DestinationDraft['values'];
  const intention =
    typeof draft['intention'] === 'string' &&
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(draft['intention'])
      ? draft['intention']
      : undefined;
  return { values: safe, intention };
}

@Injectable({ providedIn: 'root' })
export class AesDraftVault implements DestinationVault {
  private revision = 0;

  async restore(identity: SessionIdentity): Promise<DestinationDraft | null> {
    const revision = this.revision;
    try {
      const value = sessionStorage.getItem(VAULT_STORAGE_KEY);
      if (!value) return null;
      const sealed: unknown = JSON.parse(value);
      if (
        !isObject(sealed) ||
        typeof sealed['iv'] !== 'string' ||
        typeof sealed['ciphertext'] !== 'string'
      ) {
        if (revision === this.revision) this.clear();
        return null;
      }
      const clear = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv: fromBase64Url(sealed['iv']), additionalData: this.scope(identity) },
        await this.key(identity),
        fromBase64Url(sealed['ciphertext']),
      );
      const draft = readPayload(decoder.decode(clear));
      if (revision !== this.revision) return null;
      if (!draft) this.clear();
      return draft;
    } catch {
      if (revision === this.revision) this.clear();
      return null;
    }
  }

  async save(identity: SessionIdentity, draft: DestinationDraft): Promise<boolean> {
    const revision = ++this.revision;
    try {
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ciphertext = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv, additionalData: this.scope(identity) },
        await this.key(identity),
        encoder.encode(JSON.stringify({ savedAt: Date.now(), draft })),
      );
      if (revision !== this.revision) return false;
      sessionStorage.setItem(
        VAULT_STORAGE_KEY,
        JSON.stringify({
          iv: encodeBytes(iv),
          ciphertext: encodeBytes(new Uint8Array(ciphertext)),
        }),
      );
      return true;
    } catch {
      return false;
    }
  }

  clear(): void {
    ++this.revision;
    try {
      sessionStorage.removeItem(VAULT_STORAGE_KEY);
    } catch {
      /* Storage unavailable. */
    }
  }

  private key(identity: SessionIdentity): Promise<CryptoKey> {
    return crypto.subtle.importKey('raw', fromBase64Url(identity.draftKey), 'AES-GCM', false, [
      'encrypt',
      'decrypt',
    ]);
  }

  private scope(identity: SessionIdentity): Uint8Array<ArrayBuffer> {
    return encoder.encode(VAULT_STORAGE_KEY + ':' + identity.sid);
  }
}
