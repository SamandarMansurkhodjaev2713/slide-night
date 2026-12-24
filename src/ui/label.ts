import { recall, remember } from '../state/store';
import { $, $$, onLanguage, strings } from './dom';
import type { Amount } from './price';

interface Written {
  readonly name: string;
  readonly n: number;
}

/** The label somebody has already written, on this visit or an earlier one. */
export function written(): Written | null {
  try {
    const { name, n } = JSON.parse(recall('label', 'localStorage') ?? '{}') as Partial<Written>;
    return typeof name === 'string' && name && typeof n === 'number' ? { name, n } : null;
  } catch {
    return null;
  }
}

export const write = (label: Written): void =>
  remember('label', JSON.stringify(label), 'localStorage');

/** Nobody is asked twice for the same box: once there is a label, the page talks about that instead. */
export function label(amount: Amount): void {
  const tell = (): void => {
    const mine = written();
    if (!mine) return;
    const w = amount.text();
    for (const e of $$('[data-label]'))
      e.textContent = (strings.label[e.dataset['label'] ?? ''] ?? '')
        .replace('{n}', w.slides)
        .replace('{price}', w.price)
        .replace('{d}', String(w.days))
        .replace('{name}', () => mine.name);
  };
  tell();
  onLanguage(tell);
  $('#count')?.addEventListener('input', tell);
}
