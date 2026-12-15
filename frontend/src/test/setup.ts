import "@testing-library/jest-dom/vitest";

class MemoryStorage implements Storage {
  private readonly store = new Map<string, string>();

  get length(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
  }

  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }

  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }

  removeItem(key: string): void {
    this.store.delete(key);
  }

  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

if (typeof window !== "undefined") {
  let hasWorkingStorage = false;
  try {
    hasWorkingStorage =
      typeof window.localStorage !== "undefined" &&
      typeof window.localStorage.getItem === "function" &&
      typeof window.localStorage.setItem === "function" &&
      typeof window.localStorage.clear === "function";
  } catch {
    hasWorkingStorage = false;
  }

  if (!hasWorkingStorage) {
    const memoryStorage = new MemoryStorage();
    Object.defineProperty(window, "localStorage", {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "localStorage", {
      value: memoryStorage,
      configurable: true,
      writable: true,
    });
  }

  let hasWorkingSessionStorage = false;
  try {
    hasWorkingSessionStorage =
      typeof window.sessionStorage !== "undefined" &&
      typeof window.sessionStorage.getItem === "function" &&
      typeof window.sessionStorage.setItem === "function" &&
      typeof window.sessionStorage.clear === "function";
  } catch {
    hasWorkingSessionStorage = false;
  }

  if (!hasWorkingSessionStorage) {
    const memorySessionStorage = new MemoryStorage();
    Object.defineProperty(window, "sessionStorage", {
      value: memorySessionStorage,
      configurable: true,
      writable: true,
    });
    Object.defineProperty(globalThis, "sessionStorage", {
      value: memorySessionStorage,
      configurable: true,
      writable: true,
    });
  }
}
