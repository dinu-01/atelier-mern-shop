import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, '.', '');
  const target = env.VITE_BACKEND_URL || 'http://localhost:5000';
  return {
    plugins: [react()],
    server: { port: 5173, strictPort: true, proxy: { '/api': target, '/uploads': target } },
    preview: { port: 5173, proxy: { '/api': target, '/uploads': target } },
    build: { chunkSizeWarningLimit: 700, rollupOptions: { input: { main: fileURLToPath(new URL('./index.html', import.meta.url)), showroom: fileURLToPath(new URL('./showroom/index.html', import.meta.url)) }, output: { manualChunks: { vendor: ['react', 'react-dom', 'react-router-dom', '@reduxjs/toolkit', 'react-redux', 'axios'], motion: ['framer-motion'], charts: ['recharts'] } } } },
  };
});
