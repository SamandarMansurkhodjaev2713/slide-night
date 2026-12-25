import type { Content } from '../content/en';
import { type ShotName, TALL, WIDE } from '../gl/shots';
import { DECK, DEEP, type StationId } from '../state/deck';
import far from './far.json';
import { count, days, euros, RANGE, slidesWord } from '../state/price';

export type Page = 'home' | 'order' | 'lost';
const FILES: Record<Page, string> = { home: './', order: 'order.html', lost: '404.html' };

interface Context {
  readonly t: Content;
  readonly page: Page;
  /** From this file to the site root. */
  readonly root: string;
}

const quote = (s: string): string => s.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
/** `mine` names the words that take the place of these once the visitor has a label. */
const mount = (href: string, text: string, mine = ''): string =>
  `<a class="mount" href="${href}"><span${mine ? ` data-label="${mine}"` : ''}>${text}</span></a>`;
const FAR: Readonly<Record<string, string>> = far;
/** Three photographs have words in them, so there are two of each. */
const WORDY = ['tent', 'yours', 'price'];
const MIDDLE = [0, 0] as const;
/** Where the lens points, in hundredths of the frame. The photograph is pinned there and shows more than any window. */
const axis = (shot: ShotName | null): string => {
  const at = (v: number): string => (50 + v * 50).toFixed(1);
  const [wide, tall] = shot ? [WIDE[shot].shift, TALL[shot].shift] : [MIDDLE, MIDDLE];
  return `--x:${at(wide[0])};--y:${at(-wide[1])};--u:${at(tall[0])};--v:${at(-tall[1])}`;
};
const still = (
  { root, t }: Context,
  name: string,
  alt: string,
  { first = false, shot = name as ShotName | null, as = '' } = {},
): string => {
  const file = `${t.lang === 'ru' && WORDY.includes(name) ? 'ru/' : ''}${name}`;
  const at = `${root}stills/${file}`;
  const load = first ? 'loading="eager" fetchpriority="high"' : 'loading="lazy"';
  // The same photograph the size of a stamp, inside the page itself: on the wall at once, only out of focus.
  const stamp = (key: string): string =>
    FAR[key] ? `url(data:image/webp;base64,${FAR[key]})` : 'none';
  const small = `--far:${stamp(file)};--far-t:${stamp(`${file}-tall`)}`;
  return `<picture class="still${as}" style="${axis(shot)};${small}"><source media="(max-aspect-ratio: 17/20)" srcset="${at}-tall.webp"><img src="${at}.webp" alt="${quote(alt)}" width="1600" height="1024" ${load} decoding="async"></picture>`;
};

const language = ({ t, page }: Context): string => {
  const ru = t.lang === 'ru';
  const file = page === 'home' ? '' : FILES[page];
  const href = `${ru ? '../' : 'ru/'}${file}?lang=${t.other.lang}`;
  return `<a class="tool" data-lang href="${href}" lang="${t.other.lang}" hreflang="${t.other.lang}" aria-label="${t.other.label}: ${t.other.name}">${t.other.label}</a>`;
};

function header(c: Context): string {
  const { t, page } = c;
  const home = page === 'home';
  const link = (id: string): string => `${home ? '' : './'}#${id}`;
  return `<header class="top">
<a class="skip" href="order.html">${t.nav.skip}</a>
<a class="word" href="${home ? '#title' : './'}">Slide Night</a>
<div class="tools">
<button type="button" class="tool" data-menu aria-haspopup="dialog" aria-expanded="false">${t.nav.menu}</button>
${home ? `<button type="button" class="tool wide" data-lights aria-pressed="false">${t.nav.lightsOn}</button>` : ''}
<button type="button" class="tool wide" data-sound aria-pressed="false">${t.nav.soundOn}</button>
${language(c)}
</div>
</header>
<dialog class="magazine" aria-label="${t.nav.menuTitle}">
<ol>${DECK.map((s, i) => `<li style="--i:${i}"><a href="${link(s.id)}" data-pick="${i}"><b>${i + 1}</b><span>${t.slots[i]?.[0] ?? ''}</span></a></li>`).join('')}<li style="--i:12"><a href="order.html" data-pick="-1"><b>€</b><span data-label="menu">${t.nav.box}</span></a></li></ol>
${still(c, 'menu', '')}
<button type="button" class="turn" tabindex="-1" aria-hidden="true"><i></i></button>
<div class="below">
<button type="button" class="tool" data-sound aria-pressed="false">${t.nav.soundOn}</button>
<button type="button" class="tool" data-close>${t.nav.close}</button>
</div>
</dialog>`;
}

const upload = (t: Content): string => `<div class="own">
<div class="gate" data-state="empty">
<p>${t.yours.p}</p>
<label class="mount" for="photo"><span data-idle="${t.yours.choose}" data-busy="${t.yours.busy}">${t.yours.choose}</span></label>
<input id="photo" type="file" accept="image/*" aria-describedby="photo-error photo-stay">
<p class="error" id="photo-error" role="alert"></p>
<p class="small" id="photo-stay">${t.yours.stay}</p>
</div>
<div class="gate" data-state="full" hidden>
<p>${t.yours.p2}</p>
<p class="keys"><button type="button" class="key" data-photo="turn">${t.yours.turn}</button><button type="button" class="key" data-photo="change">${t.yours.change}</button><button type="button" class="key" data-photo="remove">${t.yours.remove}</button></p>
<p class="small">${t.yours.stay}</p>
</div>
</div>`;

const total = (t: Content, n: number): string =>
  `${count(n, t.lang)}\u00a0${slidesWord(n, t.lang)}, ${t.price.back.replace('{d}', String(days(n)))}`;

const enter = (t: Content, id: StationId): string =>
  DEEP.includes(id)
    ? `<p class="act enter"><button type="button" class="key" data-enter>${t.nav.enter}</button></p>`
    : '';
/** Said from inside the slide. Five words are enough there. */
const there = (t: Content, id: StationId): string =>
  DEEP.includes(id)
    ? `<div class="there"><p>${t.inside[id as keyof Content['inside']]} <span>${t.inside.look}</span></p><button type="button" class="key" data-leave>${t.nav.leave}</button></div>`
    : '';

function body(t: Content, id: StationId): string {
  const n = RANGE.start;
  switch (id) {
    case 'title':
      return `<h1>${t.title.h}</h1><p class="lead" data-label="lead">${t.title.p}</p><p class="act">${mount('order.html', t.nav.box, 'button')}<a class="link" href="#yours">${t.title.own}</a></p>`;
    case 'washing':
      return `<h2>${t.washing.h}</h2><p>${t.washing.p}</p><div class="wipe"><input type="range" id="wipe" min="0" max="100" value="50" aria-label="${t.washing.range}" aria-valuetext="50${t.washing.value}"><p aria-hidden="true"><span>${t.washing.after}</span><span>${t.washing.before}</span></p></div>${enter(t, id)}`;
    case 'picnic':
      return `<h2>${t.picnic.h}</h2><ol class="way">${t.picnic.steps.map(([a, b]) => `<li><b>${a}</b> ${b}</li>`).join('')}</ol>`;
    case 'yours':
      return `<h2 data-empty="${quote(t.yours.h)}" data-full="${quote(t.yours.h2)}">${t.yours.h}</h2>${upload(t)}`;
    case 'price':
      return `<h2>${t.price.h}</h2><div class="rule"><input type="range" id="count" min="${RANGE.min}" max="${RANGE.max}" step="${RANGE.step}" value="${n}" aria-label="${t.price.range}" aria-valuetext="${count(n, t.lang)}, ${euros(n, t.lang)}"><p class="marks" aria-hidden="true">${[50, 500, 1000, 1500, 2000].map((v) => `<i style="--at:${(v - RANGE.min) / (RANGE.max - RANGE.min)}">${count(v, t.lang)}</i>`).join('')}</p></div><p class="sum"><output for="count"><b data-price>${euros(n, t.lang)}</b> <span data-total>${total(t, n)}</span></output></p><p class="small">${t.price.each}</p>`;
    case 'ask':
      return `<h2>${t.ask.h}</h2><div class="ask">${t.ask.list.map(([q, a]) => `<details name="ask"><summary>${q}</summary><p>${a}</p></details>`).join('')}</div>`;
    case 'lights':
      return `<h2 data-label="h">${t.lights.h}</h2><p data-label="p">${t.lights.p}</p><p class="sum"><b data-price>${euros(n, t.lang)}</b> <span data-total>${total(t, n)}</span></p><p class="act">${mount('order.html', t.nav.box, 'button')}</p><p class="small foot">${t.foot}</p>`;
    default:
      return `<h2>${t[id].h}</h2><p>${t[id].p}</p>${enter(t, id)}`;
  }
}

/** The same slide before it was washed, and the place behind the ones that can be walked into. */
const more = (c: Context, id: StationId): string =>
  (id === 'washing' ? still(c, 'worn', '', { shot: 'washing', as: ' worn' }) : '') +
  (DEEP.includes(id) ? still(c, `in-${id}`, '', { shot: null, as: ' within' }) : '');

/** On a phone the light and the sound have no room at the top, so they are two more keys on the remote. */
const BULB =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8.5 16.5C8.3 14 6 12.9 6 9.3a6 6 0 0 1 12 0c0 3.6-2.3 4.7-2.5 7.2zM9.2 19.5h5.6M10.5 22h3"/></svg>';
const HORN =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.5 9.5h4l5-4.5v14l-5-4.5h-4z"/><path class="off" d="m16 9.5 5 5m0-5-5 5"/><path class="heard" d="M16 9.4a4.5 4.5 0 0 1 0 5.2M18.5 6.8a8 8 0 0 1 0 10.4"/></svg>';

const home = (c: Context): string => `<main id="evening">
${DECK.map((s, i) => `<section class="slot${i ? '' : ' on hung'}" id="${s.id}" data-i="${i}"${DEEP.includes(s.id) ? ' data-deep' : ''}>${still(c, s.id, c.t[s.id].alt, { first: !i })}${more(c, s.id)}<div class="say say-${s.id}">${body(c.t, s.id)}</div>${there(c.t, s.id)}</section>`).join('\n')}
</main>
<nav class="remote" aria-label="${c.t.nav.remote}"><button type="button" class="thumb" data-lights aria-pressed="false" aria-label="${c.t.nav.lightsOn}">${BULB}</button><button type="button" class="thumb" data-sound aria-pressed="false" aria-label="${c.t.nav.soundOn}">${HORN}</button><button type="button" data-step="-1" aria-label="${c.t.nav.back}"><i></i></button><button type="button" data-step="1" aria-label="${c.t.nav.next}"><i></i></button></nav>`;

function order(c: Context): string {
  const f = c.t.order;
  const field = (id: 'name' | 'email' | 'address', type: string, auto: string): string =>
    `<div class="field"><label for="${id}">${f[id]}</label><input id="${id}" name="${id}" type="${type}" autocomplete="${auto}" aria-describedby="${id}-error" required><p class="error" id="${id}-error" role="alert"></p></div>`;
  const n = RANGE.start;
  const options = Array.from({ length: 40 }, (_, i) => 50 + i * 50)
    .map((v) => `<option value="${v}"${v === n ? ' selected' : ''}>${count(v, c.t.lang)}</option>`)
    .join('');
  return `<main class="post">${still(c, 'order', c.t.lights.alt, { first: true })}
<div class="label">
<h1>${f.h}</h1><p>${f.lead}</p>
<form novalidate data-errors="${quote(JSON.stringify(f.errors))}" data-done="${quote(f.done)}" data-foam="${quote(f.foam)}">
${field('name', 'text', 'name')}${field('email', 'email', 'email')}${field('address', 'text', 'street-address')}
<div class="field short"><label for="slides">${f.count}</label><select id="slides" name="slides">${options}</select></div>
<label class="tick"><input type="checkbox" id="glass" name="glass"> <span>${f.glass}</span></label>
<p class="sum" aria-live="polite"><b data-price>${euros(n, c.t.lang)}</b> <span data-total>${total(c.t, n)}</span></p>
<button class="mount" type="submit"><span data-idle="${f.send}" data-busy="${f.sending}">${f.send}</span></button>
<p class="small">${f.demo}</p><p class="small">${f.pay}</p>
</form>
<div class="done" tabindex="-1" hidden><h2>${f.doneTitle}</h2><p data-said></p><p>${f.doneDemo}</p><p class="act"><button type="button" class="key" data-edit>${f.edit}</button> <a class="link" href="./">${f.home}</a></p></div>
</div></main>`;
}

const lost = (c: Context): string =>
  `<main class="gone">${still(c, 'lost', c.t.lost.h, { first: true })}<div class="say"><h1>${c.t.lost.h}</h1><p>${c.t.lost.p}</p><p class="act">${mount('./', c.t.lost.home)}</p></div></main>`;

/** If the script never comes, after eight seconds the page is the one for whoever has no scripts. */
const READY = `d.classList.add('js','waiting');setTimeout(function(){'run' in d.dataset||d.classList.remove('js','waiting')},8000);`;

/** First visit with a Russian browser goes to /ru/. A link with a language in it always wins. */
const CHOOSE = `(function(d){${READY}try{var q=new URLSearchParams(location.search).get('lang'),s=localStorage,k='slide-night-lang',ru=d.lang==='ru';if(q||ru){s.setItem(k,q||'ru');if(q)history.replaceState(null,'',location.pathname+location.hash)}else if(!s.getItem(k)){var w=/^ru/i.test(navigator.language);s.setItem(k,w?'ru':'en');if(w){var p=location.pathname.split('/'),f=p.pop();location.replace(p.join('/')+'/ru/'+f+location.hash)}}else if(s.getItem(k)==='ru'&&!document.referrer){var p2=location.pathname.split('/'),f2=p2.pop();location.replace(p2.join('/')+'/ru/'+f2+location.hash)}}catch(e){}})(document.documentElement)`;

/** The page for wrong addresses is one for the whole site and answers in English. Whoever reads Russian is sent on. */
const LOST = `(function(d){${READY}try{var s=localStorage,k='slide-night-lang',q=new URLSearchParams(location.search).get('lang'),w=q||(/\\/ru(\\/|$)/.test(location.pathname)?'ru':s.getItem(k)||(/^ru/i.test(navigator.language)?'ru':'en'));s.setItem(k,w);if(w==='ru')location.replace(new URL('ru/404.html',document.baseURI))}catch(e){}})(document.documentElement)`;

/** `site` is where the pages will live, and ends with a slash: just that slash when it is not known. */
export function render(html: string, t: Content, page: Page, site = '/'): string {
  const root = t.lang === 'ru' ? '../' : './';
  const c: Context = { t, page, root };
  const title = page === 'home' ? t.meta.title : t.meta[page];
  const file = page === 'home' ? '' : FILES[page];
  const first = page === 'home' ? 'title' : page;
  // The name of the evening and all the figures are in Latin type on both pages.
  const faces = ['chango', 'overpass', ...(t.lang === 'ru' ? ['seymour-c', 'overpass-c'] : [])];
  const strings = {
    lang: t.lang,
    page,
    root,
    slots: t.slots,
    stamps: t.stamps,
    card: t.yours.card,
    lights: [t.nav.lightsOn, t.nav.lightsOff],
    sound: [t.nav.soundOn, t.nav.soundOff],
    back: t.price.back,
    cleaned: t.washing.value,
    dark: t.yours.dark,
    broken: t.yours.broken,
    told: t.nav.told,
    label: t.label,
  };
  // The room is dark from the first byte: some browsers show their own white until the styles have come.
  const head = `<meta charset="utf-8">
<meta name="color-scheme" content="dark">
<style>html{background:#0b0807}</style>
${page === 'lost' ? `<base href="${new URL(site, 'http://x').pathname}${t.lang === 'ru' ? 'ru/' : ''}">\n` : ''}<script>${page === 'lost' && t.lang === 'en' ? LOST : CHOOSE}</script>
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${quote(t.meta.description)}">
<meta name="theme-color" content="#0b0807">
<meta property="og:title" content="${quote(title)}">
<meta property="og:description" content="${quote(t.meta.description)}">
<meta property="og:image" content="${site === '/' ? root : site}cover.jpg">
<meta property="og:type" content="website">
<link vite-ignore rel="alternate" hreflang="${t.other.lang}" href="${t.lang === 'ru' ? '../' : 'ru/'}${file}">
<link rel="icon" href="${root}icon.svg" type="image/svg+xml">
<link rel="preload" href="${root}stills/${first}.webp" as="image" type="image/webp" media="(min-aspect-ratio: 17001/20000)" fetchpriority="high">
<link rel="preload" href="${root}stills/${first}-tall.webp" as="image" type="image/webp" media="(max-aspect-ratio: 17/20)" fetchpriority="high">
${faces.map((f) => `<link rel="preload" href="${root}fonts/${f}.woff2" as="font" type="font/woff2" crossorigin>`).join('\n')}`;
  const pages = { home, order, lost };
  return html
    .replace('<html>', `<html lang="${t.lang}" data-page="${page}">`)
    .replace('<!--head-->', head)
    .replace(
      '<!--body-->',
      `<canvas class="stage" aria-hidden="true"></canvas>\n${header(c)}\n${pages[page](c)}\n<script type="application/json" id="strings">${JSON.stringify(strings).replaceAll('<', '\\u003c')}</script>`,
    );
}
