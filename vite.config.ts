import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // 3000 matches Supabase Auth's default Site URL, so email links work in dev.
  server: { port: 3000 },
  preview: { port: 3000 },
});
