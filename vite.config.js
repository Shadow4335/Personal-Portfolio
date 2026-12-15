import { defineConfig } from 'vite';
import { wgslVitePlugin } from '@vgpu/wgsl/loader-vite';
import { getIss } from './api/iss.js';

export default defineConfig({
  build: {
    target: 'es2020',
    // keep every font a real file: the CSP (font-src 'self') blocks inlined data: fonts
    assetsInlineLimit: 0,
  },
  plugins: [
    wgslVitePlugin(), // .wgsl imports for the WebGPU layer (src/gpu)
    {
      // dev only: serve /api/iss with the same code the Vercel function runs
      name: 'iss-dev-api',
      configureServer(server) {
        server.middlewares.use('/api/iss', async (_req, res) => {
          try {
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(await getIss()));
          } catch {
            res.statusCode = 502;
            res.end('{"error":"unavailable"}');
          }
        });
      },
    },
  ],
});
