import Storage from 'expo-sqlite/kv-store';

/**
 * Synchronous localStorage replacement backed by SQLite (expo-sqlite/kv-store).
 * Same method names as window.localStorage so ported code reads the same.
 */
export const localStore = {
  getItem(key) {
    try {
      return Storage.getItemSync(key);
    } catch {
      return null;
    }
  },
  setItem(key, value) {
    try {
      Storage.setItemSync(key, String(value));
    } catch {}
  },
  removeItem(key) {
    try {
      Storage.removeItemSync(key);
    } catch {}
  },
};

export default localStore;
