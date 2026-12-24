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
  label: Record<string, string>;
  /** Spoken once the page has changed its language. */
  told: string;
}

const written = (page: ParentNode): Strings =>
  JSON.parse($('#strings', page)?.textContent ?? '{}') as Strings;
const first = written(document);
/** The address may change with the language; the files stay where they were. */
const root = new URL(first.root, document.baseURI).href;
export const read = (page: ParentNode): Strings => ({ ...written(page), root });
/** Kept as one object: a change of language fills it anew. */
export const strings: Strings = { ...first, root };

const listeners: (() => void)[] = [];
/** Whoever writes words into the page writes them again after the language has changed. */
export const onLanguage = (f: () => void): void => void listeners.push(f);
export const retell = (): void => listeners.forEach((f) => f());

/**
 * The size of the picture. It is as tall as the window can get, so an address bar that slides away moves nothing.
 */
export const frame = { w: innerWidth, h: innerHeight };
export function fit(): void {
  const c = $('canvas.stage');
  frame.w = c?.clientWidth || innerWidth;
  frame.h = c?.clientHeight || innerHeight;
}

/** A switch says what it will do next: in words, or, if it is a key with a picture on it, only aloud. */
export const say = (b: HTMLElement, word: string, on: boolean): void => {
  if (b.matches('.thumb')) b.setAttribute('aria-label', word);
  else b.textContent = word;
  b.setAttribute('aria-pressed', String(on));
};

export const calm = matchMedia('(prefers-reduced-motion: reduce)');
