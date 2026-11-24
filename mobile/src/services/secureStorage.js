import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

/**
 * SakhiNidhi Hardware-Backed Secure Storage Service
 * Provides cryptographic Keystore (Android) / Keychain (iOS) storage for sensitive secrets.
 *
 * Interface Contract (PROJECT.md):
 * - saveSecret(key: string, value: string): Promise<void>
 * - getSecret(key: string): Promise<string | null>
 * - deleteSecret(key: string): Promise<void>
 */

// Resilient in-memory fallback for web preview and test environments lacking native Keystore
const fallbackMemoryStorage = new Map();

export async function saveSecret(key, value) {
  if (!key || typeof key !== 'string') {
    throw new Error('[secureStorage] Key must be a non-empty string');
  }
  if (value === undefined || value === null) {
    throw new Error('[secureStorage] Value cannot be null or undefined. Use deleteSecret() instead.');
  }

  const stringValue = String(value);

  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable && Platform.OS !== 'web') {
      await SecureStore.setItemAsync(key, stringValue, {
        keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY
      });
      return;
    }
  } catch (err) {
    console.warn(`[secureStorage] Native SecureStore unavailable, falling back to memory: ${err.message}`);
  }

  fallbackMemoryStorage.set(key, stringValue);
}

export async function getSecret(key) {
  if (!key || typeof key !== 'string') {
    return null;
  }

  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable && Platform.OS !== 'web') {
      return await SecureStore.getItemAsync(key);
    }
  } catch (err) {
    console.warn(`[secureStorage] Native SecureStore read error: ${err.message}`);
  }

  return fallbackMemoryStorage.get(key) || null;
}

export async function deleteSecret(key) {
  if (!key || typeof key !== 'string') {
    return;
  }

  try {
    const isAvailable = await SecureStore.isAvailableAsync();
    if (isAvailable && Platform.OS !== 'web') {
      await SecureStore.deleteItemAsync(key);
      return;
    }
  } catch (err) {
    console.warn(`[secureStorage] Native SecureStore delete error: ${err.message}`);
  }

  fallbackMemoryStorage.delete(key);
}
