import { count, days, euros, RANGE, slidesWord } from '../state/price';
import { recall, remember } from '../state/store';
import { $, $$, onLanguage, type Strings } from './dom';
import { written } from './label';

export interface Amount {
  readonly value: number;
  text(): { slides: string; price: string; days: number };
}

/** One number, shown wherever the page talks about money. */
export function price(t: Strings, changed: (price: string) => void): Amount {
  const saved = Number(recall('count') ?? written()?.n);
  const valid = saved >= RANGE.min && saved <= RANGE.max && saved % RANGE.step === 0;
  let n: number = valid ? saved : RANGE.start;
  const rule = $<HTMLInputElement>('#count');
  const select = $<HTMLSelectElement>('#slides');
  const words = () => ({
    slides: `${count(n, t.lang)}\u00a0${slidesWord(n, t.lang)}`,
    price: euros(n, t.lang),
    days: days(n),
  });
  const show = (): void => {
    const w = words();
    for (const e of $$('[data-price]')) e.textContent = w.price;
    for (const e of $$('[data-total]'))
      e.textContent = `${w.slides}, ${t.back.replace('{d}', String(w.days))}`;
    if (rule) {
      rule.value = String(n);
      rule.style.setProperty('--at', String((n - RANGE.min) / (RANGE.max - RANGE.min)));
      rule.setAttribute('aria-valuetext', `${w.slides}, ${w.price}`);
    }
    if (select) select.value = String(n);
  };
  let waiting = 0;
  const set = (v: number): void => {
    n = v;
    show();
    remember('count', String(n));
    cancelAnimationFrame(waiting);
    waiting = requestAnimationFrame(() => changed(euros(n, t.lang)));
  };
  rule?.addEventListener('input', () => set(Number(rule.value)));
  select?.addEventListener('change', () => set(Number(select.value)));
  show();
  onLanguage(() => {
    show();
    changed(euros(n, t.lang));
  });
  return {
    get value() {
      return n;
    },
    text: words,
  };
}
