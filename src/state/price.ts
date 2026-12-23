export const CENTS = 49;
export const RANGE = { min: 50, max: 2000, step: 50, start: 400 } as const;

/** Working days in the workshop. */
export const days = (n: number): number => (n <= 600 ? 12 : n <= 1200 ? 15 : 20);

export const euros = (n: number, lang: 'en' | 'ru'): string => {
  const sum = (n * CENTS) / 100;
  const text = sum.toLocaleString(lang === 'ru' ? 'ru-RU' : 'en-US', {
    minimumFractionDigits: sum % 1 ? 2 : 0,
    maximumFractionDigits: 2,
  });
  return lang === 'ru' ? `${text}\u00a0€` : `€${text}`;
};

export const count = (n: number, lang: 'en' | 'ru'): string =>
  lang === 'ru'
    ? n < 10000 && n > 999
      ? n.toString().replace(/(\d)(\d{3})$/, '$1\u00a0$2')
      : `${n}`
    : n.toLocaleString('en-US');

export const slidesWord = (n: number, lang: 'en' | 'ru'): string => {
  if (lang === 'en') return n === 1 ? 'slide' : 'slides';
  const form = new Intl.PluralRules('ru-RU').select(n);
  return form === 'one' ? 'слайд' : form === 'few' ? 'слайда' : 'слайдов';
};
