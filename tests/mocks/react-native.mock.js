import { vi } from 'vitest';

export const Platform = {
  OS: 'android',
  select: (options) => (options.android !== undefined ? options.android : options.default)
};

export const ToastAndroid = {
  show: vi.fn(),
  SHORT: 0,
  LONG: 1
};

export const Alert = {
  alert: vi.fn((title, message, buttons) => {
    if (buttons && buttons.length > 0) {
      const confirmBtn = buttons.find(
        (button) =>
          button.text?.includes('OK') ||
          button.text?.includes('ठीक है') ||
          button.text?.includes('स्वीकृत') ||
          !button.style
      );
      if (typeof confirmBtn?.onPress === 'function') confirmBtn.onPress();
    }
  })
};

export const StyleSheet = {
  create: (styles) => styles
};

export const Text = 'Text';
export const View = 'View';
export const TouchableOpacity = 'TouchableOpacity';
export const ScrollView = 'ScrollView';
export const FlatList = 'FlatList';
