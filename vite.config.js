import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// base نسبي: يعمل على GitHub Pages داخل أي اسم مستودع بدون إعداد إضافي
export default defineConfig({
  base: './',
  plugins: [react()],
  build: { sourcemap: false, chunkSizeWarningLimit: 700 },
})
