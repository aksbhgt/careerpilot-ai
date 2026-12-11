import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The backend's CORS rule and Supabase's Site URL expect exactly this port,
  // so fail loudly instead of silently switching to 5174.
  server: { port: 5173, strictPort: true },
})
