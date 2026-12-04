import { defineConfig } from 'vitest/config';

// The plugin is built into ONE file, dist/index.js, loaded by the core in a sandboxed iframe.
// CSS is imported as a string (?inline) and added by the SDK, so there is no separate .css file.
export default defineConfig({
  build: {
    lib: { entry: 'src/index.ts', formats: ['es'], fileName: () => 'index.js' },
    outDir: 'dist',
    // Fixed names for the extra files (e.g. timer's voices.js): a page opened before a
    // rebuild still finds them, instead of asking for a name with an old hash.
    rollupOptions: { output: { chunkFileNames: '[name].js' } },
    emptyOutDir: true,
    target: 'es2022',
  },
  test: {
    globals: true,
    environment: 'jsdom',
    include: ['src/**/*.spec.ts'],
  },
});
