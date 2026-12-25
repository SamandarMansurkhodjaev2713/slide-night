import type { Machine } from '../audio/machine';
import type { Source } from '../gl/slides';
import type { Evening } from '../scene';
import { $, calm, onLanguage } from './dom';
import { write, written } from './label';
import type { Amount } from './price';

type Field = 'name' | 'email' | 'address';
const RULES: Record<Field, (v: string) => boolean> = {
  name: (v) => v.length > 1,
  email: (v) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v),
  address: (v) => /\d/.test(v) && v.length > 7,
};

/** The name as it goes up on the wall. */
export const named = (name: string): Source => ({
  key: `name-${name}`,
  card: 'name',
  text: name
    .replace(/[|\s]+/g, ' ')
    .trim()
    .slice(0, 40),
});

/** An address label. When it is written, the lights go down and the name goes up on the wall. */
export function order(scene: () => Evening | null, amount: Amount, machine: Machine): void {
  const form = $<HTMLFormElement>('form');
  const done = $('.done');
  const said = $('[data-said]');
  const button = $<HTMLButtonElement>('button[type="submit"]', form ?? document);
  const face = button?.firstElementChild as HTMLElement | null;
  if (!form || !done || !said || !button || !face) return;
  /** `mail` is for an address that is there, but cannot be one. */
  type Said = Field | 'mail';
  const errors = (): Record<Said, string> =>
    JSON.parse(form.dataset['errors'] ?? '{}') as Record<Said, string>;
  const input = (f: Field): HTMLInputElement | null => $<HTMLInputElement>(`#${f}`, form);
  const check = (f: Field): boolean => {
    const e = input(f);
    const value = e?.value.trim() ?? '';
    const ok = RULES[f](value);
    const note = $(`#${f}-error`, form);
    if (note) note.textContent = ok ? '' : errors()[f === 'email' && value ? 'mail' : f];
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
  const put = (sent: boolean): void => {
    form.hidden = sent;
    done.hidden = !sent;
    document.documentElement.classList.toggle('sent', sent);
  };
  // Back on another evening: the label is still on the table.
  const mine = written();
  const who = input('name');
  if (mine && who) {
    who.value = mine.name;
    tell();
    put(true);
  }
  onLanguage(() => {
    if (!done.hidden) tell();
    for (const f of fields) if (input(f)?.getAttribute('aria-invalid') === 'true') check(f);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    if (button.getAttribute('aria-busy') === 'true') return;
    const wrong = fields.filter((f) => !check(f));
    if (wrong[0]) {
      machine.play('jam');
      input(wrong[0])?.focus();
      return;
    }
    button.setAttribute('aria-busy', 'true');
    face.textContent = face.dataset['busy'] ?? '';
    setTimeout(
      () => {
        button.removeAttribute('aria-busy');
        face.textContent = face.dataset['idle'] ?? '';
        machine.play('stamp');
        const name = tell();
        write({ name: name.slice(0, 40), n: amount.value });
        put(true);
        done.focus({ preventScroll: true });
        scrollTo({ top: 0, behavior: 'instant' });
        scene()?.special('done', named(name), false);
      },
      calm.matches ? 0 : 900,
    );
  });
  $('[data-edit]')?.addEventListener('click', () => {
    put(false);
    scene()?.special('order', { key: 'white', card: 'white', text: '' }, true);
    input('name')?.focus();
  });
}
