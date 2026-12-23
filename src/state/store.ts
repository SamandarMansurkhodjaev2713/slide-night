/** Storage that may be forbidden. The site must not care. */
const area = (name: 'localStorage' | 'sessionStorage'): Storage | null => {
  try {
    return window[name];
  } catch {
    return null;
  }
};

export const recall = (
  key: string,
  where: 'localStorage' | 'sessionStorage' = 'sessionStorage',
) => {
  try {
    return area(where)?.getItem(`slide-night-${key}`) ?? null;
  } catch {
    return null;
  }
};

export const remember = (
  key: string,
  value: string | null,
  where: 'localStorage' | 'sessionStorage' = 'sessionStorage',
): void => {
  try {
    if (value === null) area(where)?.removeItem(`slide-night-${key}`);
    else area(where)?.setItem(`slide-night-${key}`, value);
  } catch {
    // Full or forbidden: the evening goes on without it.
  }
};
