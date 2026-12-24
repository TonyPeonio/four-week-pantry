import react from '@vitejs/plugin-react';
import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';

/** What the published page may load. GitHub Pages cannot send this as a header, so the page states it itself. */
const RULES = [
  "default-src 'self'", "img-src 'self' data: blob:", "script-src 'self' 'wasm-unsafe-eval'", "style-src 'self' 'unsafe-inline'",
  "worker-src 'self' blob:", "connect-src 'self' data: blob:", "base-uri 'none'", "form-action 'none'", "object-src 'none'",
].join('; ');
const pageRules: Plugin = {
  name: 'page-rules',
  apply: 'build',
  transformIndexHtml: () => [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content: RULES }, injectTo: 'head-prepend' }],
};

export default defineConfig({
  // Relative addresses, so the site works inside a folder such as /four-week-pantry/.
  base: './',
  plugins: [react(), pageRules],
  worker: { format: 'es' },
  server: { port: 5190, strictPort: true },
  preview: { port: 5191, strictPort: true },
  test: { include: ['tests/**/*.test.ts'], environment: 'node', testTimeout: 60_000 },
});
