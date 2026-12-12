import { safeStorage } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type { ProviderCredentials } from '@molly/provider-registry';

interface EncryptedStoreFile {
  version: 1;
  entries: Record<string, string>;
}

export class OsCredentialStore {
  private readonly storePath: string;

  constructor(userDataPath: string) {
    this.storePath = path.join(userDataPath, 'molly-credentials.json');
  }

  private async readStore(): Promise<EncryptedStoreFile> {
    try {
      const raw = await fs.readFile(this.storePath, 'utf8');
      const parsed = JSON.parse(raw) as EncryptedStoreFile;
      if (parsed && parsed.entries) return parsed;
    } catch {
      // file does not exist yet
    }
    return { version: 1, entries: {} };
  }

  private async writeStore(data: EncryptedStoreFile): Promise<void> {
    await fs.mkdir(path.dirname(this.storePath), { recursive: true });
    await fs.writeFile(this.storePath, JSON.stringify(data, null, 2), 'utf8');
  }

  private async isEncryptionReady(): Promise<boolean> {
    const ss = safeStorage as unknown as {
      isAsyncEncryptionAvailable?: () => Promise<boolean>;
      isEncryptionAvailable?: () => boolean;
    };
    if (typeof ss.isAsyncEncryptionAvailable === 'function') {
      return ss.isAsyncEncryptionAvailable();
    }
    if (typeof ss.isEncryptionAvailable === 'function') {
      return ss.isEncryptionAvailable();
    }
    return false;
  }

  private async encrypt(plainText: string): Promise<Buffer> {
    const ss = safeStorage as unknown as {
      encryptStringAsync?: (text: string) => Promise<Buffer>;
      encryptString?: (text: string) => Buffer;
    };
    if (typeof ss.encryptStringAsync === 'function') {
      return ss.encryptStringAsync(plainText);
    }
    if (typeof ss.encryptString === 'function') {
      return ss.encryptString(plainText);
    }
    throw new Error('Electron safeStorage encryption API is unavailable.');
  }

  private async decrypt(encrypted: Buffer): Promise<string> {
    const ss = safeStorage as unknown as {
      decryptStringAsync?: (buf: Buffer) => Promise<string>;
      decryptString?: (buf: Buffer) => string;
    };
    if (typeof ss.decryptStringAsync === 'function') {
      return ss.decryptStringAsync(encrypted);
    }
    if (typeof ss.decryptString === 'function') {
      return ss.decryptString(encrypted);
    }
    throw new Error('Electron safeStorage decryption API is unavailable.');
  }

  public async setCredentials(credentialRef: string, creds: ProviderCredentials): Promise<void> {
    const available = await this.isEncryptionReady();
    if (!available) {
      throw new Error('OS secure credential encryption (safeStorage) is not available on this system.');
    }
    const payload = JSON.stringify({ apiKey: creds.apiKey.trim(), accountId: creds.accountId?.trim() || undefined });
    const encrypted = await this.encrypt(payload);
    const store = await this.readStore();
    store.entries[credentialRef] = encrypted.toString('base64');
    await this.writeStore(store);
  }

  public async getCredentials(credentialRef: string): Promise<ProviderCredentials | null> {
    const store = await this.readStore();
    const b64 = store.entries[credentialRef];
    if (!b64) return null;
    const available = await this.isEncryptionReady();
    if (!available) {
      throw new Error('OS secure credential decryption (safeStorage) is not available.');
    }
    const buf = Buffer.from(b64, 'base64');
    const decrypted = await this.decrypt(buf);
    return JSON.parse(decrypted) as ProviderCredentials;
  }

  public async deleteCredentials(credentialRef: string): Promise<void> {
    const store = await this.readStore();
    if (credentialRef in store.entries) {
      delete store.entries[credentialRef];
      await this.writeStore(store);
    }
  }
}
