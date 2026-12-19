import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';

export default defineConfig(() => {
  return {
    publicDir: path.resolve(import.meta.dirname, '../public'),
    plugins: [
      react(),
      tailwindcss(),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(import.meta.dirname, 'dist');
          const srcAssets = path.resolve(import.meta.dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
      {
        name: 'binary-download-headers',
        configureServer(server) {
          server.middlewares.use('/downloads', (req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath.endsWith('.apk')) {
              res.setHeader('Content-Type', 'application/vnd.android.package-archive');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            } else if (urlPath.endsWith('.aab')) {
              res.setHeader('Content-Type', 'application/octet-stream');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            } else if (urlPath.endsWith('.zip')) {
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            }
            next();
          });
        },
        configurePreviewServer(server) {
          server.middlewares.use('/downloads', (req, res, next) => {
            const urlPath = (req.url || '').split('?')[0];
            if (urlPath.endsWith('.apk')) {
              res.setHeader('Content-Type', 'application/vnd.android.package-archive');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            } else if (urlPath.endsWith('.aab')) {
              res.setHeader('Content-Type', 'application/octet-stream');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            } else if (urlPath.endsWith('.zip')) {
              res.setHeader('Content-Type', 'application/zip');
              res.setHeader('Content-Disposition', `attachment; filename="${path.basename(urlPath)}"`);
              res.setHeader('X-Content-Type-Options', 'nosniff');
            }
            next();
          });
        },
      },
    ],
    resolve: {
      alias: {
        '@': path.resolve(import.meta.dirname, 'src'),
      },
    },
    build: {
      rolldownOptions: {
        output: {
          codeSplitting: {
            groups: [
              {
                name: 'vendor-motion',
                test: /node_modules[\\/]motion/,
              },
              {
                name: 'vendor-lucide',
                test: /node_modules[\\/]lucide-react/,
              },
              {
                name: 'vendor-react',
                test: /node_modules[\\/]react(-dom)?/,
              },
            ],
          },
        },
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
