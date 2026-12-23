import type { Evening } from '../scene';
import { remember } from '../state/store';
import { $, calm, onLanguage, read, retell, strings } from './dom';

const WORDS = [
  'aria-label',
  'aria-valuetext',
  'alt',
  'href',
  'hreflang',
  'lang',
  'src',
  'srcset',
  'data-idle',
  'data-busy',
  'data-empty',
  'data-full',
  'data-errors',
  'data-done',
  'data-foam',
];
const said = (n: Node): n is Text => n.nodeType === Node.TEXT_NODE && !!n.nodeValue?.trim();

/** Both pages come from one template, so they can be walked side by side. Only words are taken: state stays. */
function retype(mine: Element, theirs: Element): void {
  if (mine.matches('script, canvas, .error, [data-said]')) return;
  for (const name of WORDS) {
    const word = theirs.getAttribute(name);
    if (word === null || word === mine.getAttribute(name)) continue;
    // A photo the visitor has put in is nobody's translation.
    if (name === 'src' && mine.getAttribute('src')?.startsWith('data:')) continue;
    mine.setAttribute(name, word);
  }
  const [a, b] = [[...mine.childNodes].filter(said), [...theirs.childNodes].filter(said)];
  a.forEach((node, i) => {
    const word = b[i]?.nodeValue;
    if (word && word !== node.nodeValue) node.nodeValue = word;
  });
  const others = theirs.children;
  [...mine.children].forEach((child, i) => {
    const other = others[i];
    if (other) retype(child, other);
  });
}

/** The other language is the other face of the same slide. */
export function language(scene: () => Evening | null): void {
  const link = $<HTMLAnchorElement>('[data-lang]');
  if (!link) return;
  const pages = new Map<string, Promise<Document>>();
  const voice = document.createElement('p');
  voice.className = 'voice';
  voice.setAttribute('role', 'status');
  document.body.append(voice);
  let here = location.pathname;

  const fetchPage = (path: string): Promise<Document> => {
    const known = pages.get(path);
    if (known) return known;
    const page = fetch(path).then(async (answer) => {
      if (!answer.ok) throw new Error(`page ${answer.status}`);
      return new DOMParser().parseFromString(await answer.text(), 'text/html');
    });
    pages.set(path, page);
    page.catch(() => pages.delete(path));
    return page;
  };
  const ready = (): void => {
    fetchPage(new URL(link.href).pathname).catch(() => undefined);
    // Both alphabets, or the first line would change its face a moment later.
    void document.fonts.load('80px "Seymour One"', 'Я');
    void document.fonts.load('80px Chango', 'A');
    void document.fonts.load('500 18px Overpass', 'AЯ');
  };
  for (const event of ['pointerenter', 'focus', 'touchstart'] as const)
    link.addEventListener(event, ready, { passive: true });

  const apply = (page: Document): void => {
    for (const child of [...document.body.children].entries()) {
      const other = page.body.children[child[0]];
      if (other && other.tagName === child[1].tagName) retype(child[1], other);
    }
    document.title = page.title;
    for (const q of [
      'meta[name="description"]',
      'meta[property="og:title"]',
      'meta[property="og:description"]',
    ])
      $(q)?.setAttribute('content', $(q, page)?.getAttribute('content') ?? '');
    const alternate = $('link[rel="alternate"]', page);
    if (alternate) $('link[rel="alternate"]')?.replaceWith(alternate.cloneNode());
    Object.assign(strings, read(page));
    document.documentElement.lang = strings.lang;
    remember('lang', strings.lang, 'localStorage');
    retell();
    voice.textContent = strings.told;
  };

  /** The words leave with the slide, turn over in the dark and drop back with it. */
  const turn = (page: Document): void => {
    const words = $('.slot.on > .say, .gone .say, .label');
    const e = scene();
    if (!e || calm.matches || !words) {
      if (e) e.turnOver(() => apply(page));
      else apply(page);
      return;
    }
    const up = { transform: 'perspective(900px) translateY(-34px) rotateY(0deg)' };
    words.classList.add('over');
    words
      .animate(
        [
          { transform: 'perspective(900px) translateY(0) rotateY(0deg)', easing: 'ease-in-out' },
          { ...up, offset: 0.48, easing: 'ease-in' },
          { transform: 'perspective(900px) translateY(-34px) rotateY(90deg)' },
        ],
        { duration: 290, fill: 'forwards' },
      )
      .finished.then((out) => {
        words.animate(
          [
            {
              transform: 'perspective(900px) translateY(-34px) rotateY(-90deg)',
              easing: 'ease-out',
            },
            { ...up, offset: 0.57, easing: 'cubic-bezier(.5,0,1,.5)' },
            { transform: 'perspective(900px) translateY(0) rotateY(0deg)' },
          ],
          { duration: 262 },
        );
        out.cancel();
        setTimeout(() => words.classList.remove('over'), 262);
      })
      .catch(() => undefined);
    e.turnOver(() => apply(page));
  };

  const go = async (address: string, push: boolean): Promise<void> => {
    const url = new URL(address, location.href);
    url.search = '';
    try {
      const page = await fetchPage(url.pathname);
      if (push) history.pushState(null, '', url.pathname + location.hash);
      here = url.pathname;
      turn(page);
    } catch {
      location.assign(address);
    }
  };
  link.addEventListener('click', (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    void go(link.href, true);
  });
  addEventListener('popstate', () => {
    if (location.pathname !== here) void go(location.href, false);
  });
  onLanguage(() => setTimeout(ready, 1500));
  setTimeout(ready, 4000);
}
