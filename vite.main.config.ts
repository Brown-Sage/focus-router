import { defineConfig } from 'vite';

// https://vitejs.dev/config
export default defineConfig({
  build: {
    assetsInlineLimit: 100_000,
    rollupOptions: {
      external: [/^node:/],
    },
  },
});
