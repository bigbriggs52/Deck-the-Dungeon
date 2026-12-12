import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { execSync } from 'node:child_process';

// Build number = GitHub Actions run number on deploys, "dev" locally.
function gitSha(): string {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.slice(0, 7);
  try { return execSync('git rev-parse --short HEAD').toString().trim(); } catch { return 'local'; }
}
const BUILD = process.env.GITHUB_RUN_NUMBER ?? 'dev';

// Relative base so the build works at https://<user>.github.io/<repo>/ whatever the repo's casing.
export default defineConfig({
  base: './',
  define: {
    __BUILD__: JSON.stringify(BUILD),
    __COMMIT__: JSON.stringify(gitSha()),
    __BUILD_DATE__: JSON.stringify(new Date().toISOString().slice(0, 10)),
  },
  plugins: [
    react(),
    {
      // version.json lets the game ask "is there a newer build?" (never cached by the service worker).
      name: 'version-file',
      generateBundle() {
        this.emitFile({ type: 'asset', fileName: 'version.json', source: JSON.stringify({ build: BUILD, commit: gitSha() }) });
      },
    },
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['icons/*.png', 'icons/*.svg'],
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,json}'],
        globIgnores: ['**/version.json'],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
      manifest: {
        name: 'Deck the Dungeon',
        short_name: 'Deck Dungeon',
        description: 'A goofy dungeon card battler with an idle tapper and a loot slot.',
        theme_color: '#14121c',
        background_color: '#14121c',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
    }),
  ],
  test: { environment: 'node' },
});
