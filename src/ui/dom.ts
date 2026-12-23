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
  /** Spoken once the page has changed its language. */
  told: string;
}

const written = (page: ParentNode): Strings =>
  JSON.parse($('#strings', page)?.textContent ?? '{}') as Strings;
const first = written(document);
/** The address may change with the language; the files stay where they were. */
const root = new URL(first.root, location.href).href;
export const read = (page: ParentNode): Strings => ({ ...written(page), root });
/** Kept as one object: a change of language fills it anew. */
export const strings: Strings = { ...first, root };

const listeners: (() => void)[] = [];
/** Whoever writes words into the page writes them again after the language has changed. */
export const onLanguage = (f: () => void): void => void listeners.push(f);
export const retell = (): void => listeners.forEach((f) => f());

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
