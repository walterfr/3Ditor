/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [tailwindcss()],
  // Caminhos relativos: o mesmo build serve na raiz (preview) e em /3Ditor/ (GitHub Pages).
  base: './',
  // IPv4 explícito: `adb reverse tcp:5173 tcp:5173` liga o celular em 127.0.0.1 (no Windows "localhost" vira só ::1).
  server: { host: '127.0.0.1' },
  test: { environment: 'node' },
});
