// Build variant for a standalone web page (not the CrazyGames upload):
// three.js and the two pixel fonts load from public CDNs instead of being
// bundled, and the CrazyGames SDK tag is dropped (the game runs standalone
// without it). Output: dist-page/
import { defineConfig } from 'vite';

const THREE_URL = 'https://cdn.jsdelivr.net/npm/three@0.187.0/build/three.module.js';
const FONTS = 'https://fonts.googleapis.com/css2?family=Jacquarda+Bastarda+9&family=Pixelify+Sans:wght@400;600&display=swap';

export default defineConfig({
  base: './',
  build: {
    outDir: 'dist-page', assetsInlineLimit: 0, chunkSizeWarningLimit: 2000, target: 'es2020',
    rollupOptions: { external: ['three'], output: { paths: { three: THREE_URL } } },
  },
  plugins: [{
    name: 'page-variant',
    enforce: 'pre',
    transform(code, id) {
      if (id.endsWith('/src/ui/style.css')) return code.replace(/@import '@fontsource\/[^']+';\n?/g, '');
      return null;
    },
    transformIndexHtml(html) {
      return html
        .replace(/\s*<script src="https:\/\/sdk\.crazygames\.com[^"]*"><\/script>/, '')
        .replace('</title>', `</title>\n  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />\n  <link rel="stylesheet" href="${FONTS}" />`);
    },
  }],
});
