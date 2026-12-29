import { defineConfig } from 'vite';

/** Bundles the storefront plugin with all its assets into one script. */
export default defineConfig({
  publicDir: false,
  assetsInclude: ['**/*.hdr'],
  build: {
    outDir: 'plugin',
    lib: { entry: 'src/plugin/index.ts', name: 'GolfBall3DPlugin', formats: ['iife'], fileName: () => 'golf-ball-3d.js' },
    chunkSizeWarningLimit: 2500,
  },
});
