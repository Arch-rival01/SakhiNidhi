import { create } from 'twrnc';

/**
 * Tailwind for React Native (twrnc). Same theme tokens as the web tailwind.config.js,
 * so web classNames carry over: style={tw`min-h-[52px] bg-[#165A3E] rounded-2xl`}
 */
const tw = create({
  theme: {
    extend: {
      colors: {
        forest: {
          50: '#f0fdf4',
          100: '#dcfce7',
          500: '#22c55e',
          700: '#15803d',
          800: '#166534',
          900: '#1B6B4A',
          950: '#0f3f2b',
        },
        turmeric: {
          50: '#fffbeb',
          100: '#fef3c7',
          400: '#fbbf24',
          500: '#E8892B',
          600: '#d97706',
          700: '#b45309',
        },
        cream: {
          50: '#FFFFFF',
          100: '#FFFDF9',
          200: '#FFF9F0',
          300: '#F7EFE1',
          400: '#ECE0CE',
        },
        terracotta: {
          50: '#fef2f2',
          100: '#fee2e2',
          500: '#ef4444',
          600: '#dc2626',
          700: '#D94E34',
          800: '#991b1b',
        },
        money: {
          in: '#1B6B4A',
          out: '#D94E34',
          pending: '#E8892B',
          info: '#1E40AF',
        },
      },
      minHeight: { touch: '56px' },
      minWidth: { touch: '56px' },
    },
  },
});

export const COLORS = {
  forest: '#165A3E',
  forestDark: '#0E3D2A',
  turmeric: '#E8892B',
  terracotta: '#D94E34',
  bg: '#F8F9FA',
  slate900: '#0F172A',
  slate700: '#334155',
  slate500: '#64748B',
  slate400: '#94A3B8',
  white: '#FFFFFF',
};

export default tw;
