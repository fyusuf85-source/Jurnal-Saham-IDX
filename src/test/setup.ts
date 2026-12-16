import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Node 22+ mendefinisikan global localStorage/sessionStorage eksperimental yang
// bernilai undefined tanpa flag --localstorage-file dan dapat menutupi jsdom.
// Polyfill in-memory agar test dapat memeriksa perilaku penyimpanan.
class MemoryStorage {
  private data = new Map<string, string>();

  get length(): number {
    return this.data.size;
  }

  clear(): void {
    this.data.clear();
  }

  getItem(key: string): string | null {
    return this.data.has(key) ? (this.data.get(key) as string) : null;
  }

  key(index: number): string | null {
    return Array.from(this.data.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.data.delete(key);
  }

  setItem(key: string, value: string): void {
    this.data.set(key, String(value));
  }
}

function pasangStorage(nama: 'localStorage' | 'sessionStorage'): void {
  let ada: Storage | undefined;
  try {
    ada = (globalThis as unknown as Record<string, Storage | undefined>)[nama];
  } catch {
    ada = undefined;
  }
  if (ada) {
    try {
      // Pastikan instance yang sama terlihat di window (jsdom).
      if (typeof window !== 'undefined' && !window[nama]) {
        Object.defineProperty(window, nama, { value: ada, configurable: true });
      }
    } catch {
      // abaikan
    }
    return;
  }
  const store = new MemoryStorage() as unknown as Storage;
  try {
    Object.defineProperty(globalThis, nama, { value: store, configurable: true, writable: true });
  } catch {
    // abaikan
  }
  try {
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, nama, { value: store, configurable: true });
    }
  } catch {
    // abaikan
  }
}

pasangStorage('localStorage');
pasangStorage('sessionStorage');

afterEach(() => {
  cleanup();
});
