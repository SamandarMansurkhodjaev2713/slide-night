import type { Evening } from '../scene';
import { $, calm, onLanguage } from './dom';
import type { Amount } from './price';

type Field = 'name' | 'email' | 'address';
const RULES: Record<Field, (v: string) => boolean> = {
  name: (v) => v.length > 1,
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  address: (v) => /\d/.test(v) && v.length > 7,
};

/** An address label. When it is written, the lights go down and the name goes up on the wall. */
export function order(scene: () => Evening | null, amount: Amount): void {
  const form = $<HTMLFormElement>('form');
  const done = $('.done');
  const said = $('[data-said]');
  const button = $<HTMLButtonElement>('button[type="submit"]', form ?? document);
  const face = button?.firstElementChild as HTMLElement | null;
  if (!form || !done || !said || !button || !face) return;
  const errors = (): Record<Field, string> =>
    JSON.parse(form.dataset['errors'] ?? '{}') as Record<Field, string>;
  const input = (f: Field): HTMLInputElement | null => $<HTMLInputElement>(`#${f}`, form);
  const check = (f: Field): boolean => {
    const e = input(f);
    const ok = RULES[f](e?.value.trim() ?? '');
    const note = $(`#${f}-error`, form);
    if (note) note.textContent = ok ? '' : errors()[f];
    e?.setAttribute('aria-invalid', String(!ok));
    return ok;
  };
  const fields = Object.keys(RULES) as Field[];
  for (const f of fields)
    input(f)?.addEventListener('input', () => {
      if (input(f)?.getAttribute('aria-invalid') === 'true') check(f);
    });

  /** Writes out the finished label and returns the name on it. */
  const tell = (): string => {
    const name = input('name')?.value.trim() ?? '';
    const w = amount.text();
    const glass = $<HTMLInputElement>('#glass', form)?.checked;
    said.textContent =
      (form.dataset['done'] ?? '')
        .replace('{n}', w.slides)
        .replace('{price}', w.price)
        .replace('{d}', String(w.days))
        .replace('{name}', () => name) + (glass ? ` ${form.dataset['foam'] ?? ''}` : '');
    return name;
  };
  onLanguage(() => {
    if (!done.hidden) tell();
    for (const f of fields) if (input(f)?.getAttribute('aria-invalid') === 'true') check(f);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (button.getAttribute('aria-busy') === 'true') return;
    const wrong = fields.filter((f) => !check(f));
    if (wrong[0]) {
      input(wrong[0])?.focus();
      return;
    }
    button.setAttribute('aria-busy', 'true');
    face.textContent = face.dataset['busy'] ?? '';
    setTimeout(
      () => {
        button.removeAttribute('aria-busy');
        face.textContent = face.dataset['idle'] ?? '';
        const name = tell();
        form.hidden = true;
        done.hidden = false;
        done.focus({ preventScroll: true });
        scrollTo({ top: 0, behavior: 'instant' });
        document.documentElement.classList.add('sent');
        scene()?.special(
          'yours',
          { key: `name-${name}`, card: 'yours', text: name.slice(0, 18) },
          false,
        );
      },
      calm.matches ? 0 : 900,
    );
  });
  $('[data-edit]')?.addEventListener('click', () => {
    form.hidden = false;
    done.hidden = true;
    document.documentElement.classList.remove('sent');
    scene()?.special('order', { key: 'white', card: 'white', text: '' }, true);
    input('name')?.focus();
  });
}
