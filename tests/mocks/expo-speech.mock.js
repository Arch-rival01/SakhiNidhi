// In-memory mock for expo-speech used by Node-based mobile tests.
import { vi } from 'vitest';

export const speak = vi.fn();
export const stop = vi.fn().mockResolvedValue();
export const isSpeakingAsync = vi.fn().mockResolvedValue(false);
export const getAvailableVoicesAsync = vi.fn().mockResolvedValue([
  { language: 'hi-IN', identifier: 'hi-in-x-hie-local' }
]);
