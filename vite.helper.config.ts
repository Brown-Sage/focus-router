import { defineConfig } from 'vite';

// Standalone build for the privileged helper (also built by forge for packaging).
export default defineConfig({
  build: {
    outDir: '.vite/build',
    emptyOutDir: false,
    minify: false,
    lib: {
      entry: 'src/helper/helper.ts',
      formats: ['cjs'],
      fileName: () => 'helper.js',
    },
    rollupOptions: {
      external: [/^node:/],
      output: {
        entryFileNames: 'helper.js',
      },
    },
  },
});
