// Turns the regular build in dist/ into ONE self-contained index.html in
// dist-cg/: the JS bundle and stylesheet are inlined and the pixel fonts are
// embedded as base64 woff2. Only the CrazyGames SDK <script> stays external,
// as the platform requires. Run after "vite build"; zip.mjs then packs it.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const dist = join(root, 'dist');
const out = join(root, 'dist-cg');
if (!existsSync(join(dist, 'index.html'))) {
  console.error('dist/index.html not found: run "vite build" first.');
  process.exit(1);
}

let html = readFileSync(join(dist, 'index.html'), 'utf8');

// stylesheet: embed woff2 fonts as data URIs and drop the legacy woff fallbacks
html = html.replace(/<link rel="stylesheet"[^>]*href="\.\/([^"]+\.css)"[^>]*>/g, (_, href) => {
  const cssPath = join(dist, href);
  let css = readFileSync(cssPath, 'utf8');
  css = css.replace(/,\s*url\([^)]+\.woff\)\s*format\(["']woff["']\)/g, '');
  css = css.replace(/url\(["']?([^)"']+\.woff2)["']?\)/g, (m, file) => {
    const data = readFileSync(join(dirname(cssPath), file)).toString('base64');
    return `url(data:font/woff2;base64,${data})`;
  });
  if (/url\((?!data:)/.test(css)) throw new Error('stylesheet still references an external file');
  return `<style>${css.replace(/<\/style/gi, '<\\/style')}</style>`;
});

// module script: inline it ("</script" and "<!--" must not appear raw inside)
html = html.replace(/<script type="module"[^>]*src="\.\/([^"]+\.js)"[^>]*><\/script>/g, (_, src) => {
  const js = readFileSync(join(dist, src), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  return `<script type="module">${js}</script>`;
});

if (/(src|href)="\.?\/?assets\//.test(html)) throw new Error('index.html still references files in assets/');

rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(join(out, 'index.html'), html);
console.log(`Wrote ${relative(root, join(out, 'index.html'))}: ${(Buffer.byteLength(html) / 1024 / 1024).toFixed(2)} MB, single file`);
