import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 5190, strictPort: true },
  // manifold-3d finds its .wasm beside its own script (new URL(..., import.meta.url)); pre-bundled, it would look
  // in the optimiser's folder, where the file is not.
  optimizeDeps: { exclude: ['manifold-3d'] },
  // three.js alone is larger than Vite's default 500 kB warning.
  build: { chunkSizeWarningLimit: 1600 },
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
})
