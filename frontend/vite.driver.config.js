import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// App del conductor para el APK: npm run build:driver → dist-driver/index.html (Capacitor)
export default defineConfig({
  plugins: [react()],
  base: './',
  build: { outDir: 'dist-driver', emptyOutDir: true, rollupOptions: { input: 'driver.html' } }
})
