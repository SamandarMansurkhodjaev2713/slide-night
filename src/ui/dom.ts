export const $ = <T extends HTMLElement = HTMLElement>(
  q: string,
  root: ParentNode = document,
): T | null => root.querySelector<T>(q);
export const $$ = <T extends HTMLElement = HTMLElement>(
  q: string,
  root: ParentNode = document,
): T[] => [...root.querySelectorAll<T>(q)];

/** Words the scripts need, written into the page by the build. */
export interface Strings {
  lang: 'en' | 'ru';
  page: 'home' | 'order' | 'lost';
  root: string;
  slots: [string, string][];
  stamps: { summer: string; winter: string };
  card: string;
  lights: [string, string];
  sound: [string, string];
  back: string;
  cleaned: string;
  dark: string;
  broken: string;
}

export const strings = JSON.parse($('#strings')?.textContent ?? '{}') as Strings;
export const calm = matchMedia('(prefers-reduced-motion: reduce)');
