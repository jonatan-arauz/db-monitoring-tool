import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'
import tailwindcss from '@tailwindcss/vite'
// https://vite.dev/config/
export default defineConfig({
  server: {
    port: 5174,
    proxy: {
      // En desarrollo, /api va al backend (API_URL permite cambiarlo)
      "/api": process.env.API_URL || "http://localhost:3000"
    }
  },
  plugins: [
    react(),
    tailwindcss(),
  ],
})
