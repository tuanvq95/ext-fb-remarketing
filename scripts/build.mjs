import react from '@vitejs/plugin-react';
import { build } from 'vite';

// Content script không dùng được ES import nên build riêng thành một file IIFE.
const shared = {
  configFile: false,
  plugins: [react()],
  define: { 'process.env.NODE_ENV': JSON.stringify('production') },
};

await build({
  ...shared,
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    lib: {
      entry: 'src/background/serviceWorker.ts',
      formats: ['es'],
      fileName: () => 'background.js',
    },
  },
});

await build({
  ...shared,
  publicDir: false,
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    lib: {
      entry: 'src/content/sidebar.tsx',
      formats: ['iife'],
      name: 'FanpageRemarketing',
      fileName: () => 'content.js',
    },
  },
});
