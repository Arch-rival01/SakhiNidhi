// In-memory mock for expo-haptics. Kept out of the real native module so Node
// tests can import mobile services without an Expo runtime.
import { vi } from 'vitest';

export const ImpactFeedbackStyle = { Light: 'light', Medium: 'medium', Heavy: 'heavy' };
export const NotificationFeedbackType = { Success: 'success', Warning: 'warning', Error: 'error' };

export const impactAsync = vi.fn().mockResolvedValue();
export const notificationAsync = vi.fn().mockResolvedValue();
export const selectionAsync = vi.fn().mockResolvedValue();
