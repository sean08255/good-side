import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

// "vite build" makes the real shop. "vite build --mode demo" makes the demo that runs inside the browser.
export default defineConfig(({ mode }) => ({
  root: 'web',
  base: './',
  plugins: [react()],
  build: { outDir: mode === 'demo' ? '../docs' : '../dist', emptyOutDir: true },
  server: { port: 5190, proxy: { '/api/': 'http://localhost:8787' } },
}));
