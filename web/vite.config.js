import { defineConfig } from 'vite';

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 6000,
    assetsInlineLimit: 0,
    // duas páginas: o app Taubaté 3D e o jogo Caminhada Center Vale
    rollupOptions: {
      input: { main: 'index.html', caminhada: 'caminhada.html' },
    },
  },
  worker: { format: 'es' },
  server: { host: true },
});
