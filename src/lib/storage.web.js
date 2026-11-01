/**
 * Web build: synchronous localStorage (same interface as the native SQLite kv-store version).
 */
export const localStore = {
  getItem(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      window.localStorage.setItem(key, String(value));
    } catch {}
  },
  removeItem(key) {
    try {
      window.localStorage.removeItem(key);
    } catch {}
  },
};

export default localStore;
