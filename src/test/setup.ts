import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

// Selalu pakai MemoryStorage agar test deterministik di semua versi Node
// (jsdom Storage di Node 20 tidak selalu bisa di-spy; Node 22+ punya global
// localStorage eksperimental yang bisa menutupi jsdom).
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
  const store = new MemoryStorage() as unknown as Storage;
  try {
    Object.defineProperty(globalThis, nama, { value: store, configurable: true, writable: true });
  } catch {
    // abaikan
  }
  try {
    if (typeof window !== 'undefined') {
      Object.defineProperty(window, nama, { value: store, configurable: true, writable: true });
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
