import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { fileURLToPath } from 'node:url'

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  resolve: {
    alias: mode === 'test'
      ? [
          ['expo-sqlite', './tests/mocks/expo-sqlite.mock.js'],
          ['expo-secure-store', './tests/mocks/expo-secure-store.mock.js'],
          ['expo-file-system', './tests/mocks/expo-file-system.mock.js'],
          ['expo-av', './tests/mocks/expo-av.mock.js'],
          ['expo-haptics', './tests/mocks/expo-haptics.mock.js'],
          ['expo-speech', './tests/mocks/expo-speech.mock.js'],
          ['expo-image-picker', './tests/mocks/expo-image-picker.mock.js'],
          ['react-native', './tests/mocks/react-native.mock.js']
        ].map(([find, file]) => ({
          find: new RegExp(`^${find}$`),
          replacement: fileURLToPath(new URL(file, import.meta.url))
        }))
      : []
  },
  build: {
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            // 1. PDF generation engines (jspdf, html2canvas, purify)
            if (id.includes('jspdf') || id.includes('html2canvas') || id.includes('purify')) {
              return 'vendor-pdf';
            }
            // 2. Charting libraries (chart.js, react-chartjs-2)
            if (id.includes('chart.js') || id.includes('react-chartjs-2')) {
              return 'vendor-charts';
            }
            // 3. UI, animations & icons (framer-motion, lucide-react)
            if (id.includes('framer-motion') || id.includes('lucide-react')) {
              return 'vendor-ui';
            }
            // 4. Offline IndexedDB client (dexie, dexie-react-hooks)
            if (id.includes('dexie')) {
              return 'vendor-db';
            }
            // 5. Lightweight utilities (qrcode, canvas-confetti, capacitor)
            if (id.includes('qrcode') || id.includes('canvas-confetti') || id.includes('@capacitor')) {
              return 'vendor-utils';
            }
            // 6. Core React runtime & translation (react, react-dom, i18next)
            if (id.includes('react') || id.includes('react-dom') || id.includes('i18next')) {
              return 'vendor-react';
            }
          }
        }
      }
    }
  },
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/setup.js'],
    server: {
      deps: {
        inline: ['@supabase/supabase-js']
      }
    }
  }
}))
