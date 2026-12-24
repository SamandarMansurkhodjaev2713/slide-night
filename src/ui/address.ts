import { $, $$ } from './dom';

const NAMES = ['href', 'src', 'srcset', 'data-was'];

/**
 * Every address on the page is written out in full. The language changes the address of the page itself, and
 * whatever was written relative to it would then lead somewhere else, even out of the site.
 */
export function settle(page: Document, at: string): void {
  const base = new URL($('base', page)?.getAttribute('href') ?? '', at);
  const all = NAMES.map((name) => `body [${name}]`);
  for (const e of $$([...all, 'link[rel="icon"]', 'link[rel="alternate"]'].join(), page))
    for (const name of NAMES) {
      const to = e.getAttribute(name);
      // A bare name of a slide belongs to whichever page is open.
      if (to && !/^(#|data:)/.test(to)) e.setAttribute(name, new URL(to, base).href);
    }
}
