import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const server = process.env.GAME_SERVER ?? 'http://localhost:3001';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/socket.io': { target: server, ws: true },
      '/cards': server,
      '/api': server,
    },
  },
});
