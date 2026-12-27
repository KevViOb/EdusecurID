import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En desarrollo, `netlify dev` sirve las funciones en /api; Vite solo sirve el frontend
export default defineConfig({
  plugins: [react()],
  build: { chunkSizeWarningLimit: 2500 },
});
