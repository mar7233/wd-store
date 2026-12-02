import { defineConfig } from 'vite';

// base './' so the build also works from a sub-folder or a static preview host.
// Dev server on port 3000: Supabase's default Site URL is http://localhost:3000,
// so sign-up confirmation links come back to the running site without extra settings.
export default defineConfig({
  base: './',
  server: { port: 3000, strictPort: true, fs: { allow: ['.'] } },
  preview: { port: 3000 },
  build: { outDir: 'dist', assetsInlineLimit: 0 },
});
