import { defineConfig, type Plugin } from 'vite';
import { en } from './src/content/en';
import { ru } from './src/content/ru';
import { type Page, render } from './src/pages/render';

const PAGES: Record<string, Page> = { index: 'home', order: 'order', 404: 'lost' };

/** Known where the site is published from: a wrong address may be any number of folders deep. */
const published = process.env['GITHUB_WORKFLOW'] === 'pages';
const [owner, repo] = (published ? (process.env['GITHUB_REPOSITORY'] ?? '') : '').split('/');
const SITE = owner && repo ? `https://${owner.toLowerCase()}.github.io/${repo}/` : '/';

/** Both languages are written into the HTML at build time, so the words are there before any script. */
const pages = (): Plugin => ({
  name: 'slide-night-pages',
  transformIndexHtml: {
    order: 'pre',
    handler(html, { path }) {
      const page = PAGES[path.split('/').pop()?.replace('.html', '') || 'index'];
      return page ? render(html, path.includes('/ru/') ? ru : en, page, SITE) : html;
    },
  },
});

export default defineConfig({
  base: './',
  plugins: [pages()],
  server: { port: 5107, strictPort: true },
  preview: { port: 5207, strictPort: true },
  build: {
    target: 'es2022',
    chunkSizeWarningLimit: 800,
    rollupOptions: {
      input: Object.fromEntries(
        Object.keys(PAGES).flatMap((name) => [
          [name, `${name}.html`],
          [`ru-${name}`, `ru/${name}.html`],
        ]),
      ),
    },
  },
});
