// In-memory mock for expo-image-picker used by Node-based mobile tests.
import { vi } from 'vitest';

export const requestCameraPermissionsAsync = vi.fn().mockResolvedValue({ status: 'granted' });
export const requestMediaLibraryPermissionsAsync = vi.fn().mockResolvedValue({ status: 'granted' });
export const launchCameraAsync = vi.fn().mockResolvedValue({
  canceled: false,
  assets: [{ uri: 'file://mock-photo.jpg' }]
});
export const launchImageLibraryAsync = vi.fn().mockResolvedValue({
  canceled: false,
  assets: [{ uri: 'file://mock-doc.jpg' }]
});
