import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

export default defineConfig({
  plugins: [react()],
  server: { port: 5190, strictPort: true },
  // three.js alone is larger than Vite's default 500 kB warning.
  build: { chunkSizeWarningLimit: 1600 },
  test: { environment: 'node', include: ['src/**/*.test.{ts,tsx}'] },
})
