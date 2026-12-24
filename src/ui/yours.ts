import type { Evening } from '../scene';
import { recall, remember } from '../state/store';
import { $, $$, onLanguage, type Strings } from './dom';
import { develop, quarter } from './photo';

const open = (src: string): Promise<HTMLImageElement> =>
  new Promise((ok, no) => {
    const image = new Image();
    image.onload = () => ok(image);
    image.onerror = no;
    image.src = src;
  });

/** The visitor's own slide. It is read, straightened and shown here; nothing is sent anywhere. */
export function yours(scene: () => Evening | null, t: Strings): () => HTMLCanvasElement | null {
  const input = $<HTMLInputElement>('#photo');
  const error = $('#photo-error');
  const button = $('label[for="photo"] span');
  const title = $('.say-yours h2');
  const slot = $('#yours');
  let photo: HTMLCanvasElement | null = null;
  const own = (): HTMLCanvasElement | null => photo;
  if (!input || !error || !button || !title || !slot) return own;

  const name = (): void => {
    title.textContent = (photo ? title.dataset['full'] : title.dataset['empty']) ?? '';
    error.textContent = '';
  };
  onLanguage(name);
  const show = (): void => {
    for (const g of $$('.gate[data-state]')) g.hidden = (g.dataset['state'] === 'full') !== !!photo;
    name();
    scene()?.setPhoto(photo);
    if (scene()) return;
    // The page without a projector shows it as a photograph, and the old one comes back afterwards.
    const film = photo?.toDataURL('image/jpeg', 0.85);
    for (const [q, name] of [
      ['.still img', 'src'],
      ['.still source', 'srcset'],
    ] as const) {
      const at = $(q, slot);
      if (!at) continue;
      at.dataset['was'] ??= new URL(at.getAttribute(name) ?? '', document.baseURI).href;
      at.setAttribute(name, film ?? at.dataset['was']);
      if (!film) delete at.dataset['was'];
    }
  };
  const keep = (): void => {
    if (!photo) return remember('photo', null);
    const c = document.createElement('canvas');
    const k = 900 / Math.max(photo.width, photo.height);
    c.width = photo.width * k;
    c.height = photo.height * k;
    c.getContext('2d')?.drawImage(photo, 0, 0, c.width, c.height);
    remember('photo', c.toDataURL('image/jpeg', 0.82));
  };
  const take = async (file: File): Promise<void> => {
    error.textContent = '';
    button.textContent = button.dataset['busy'] ?? '';
    const url = URL.createObjectURL(file);
    try {
      const done = develop(await open(url));
      if (done === 'dark') error.textContent = t.dark;
      else {
        photo = done;
        show();
        keep();
      }
    } catch {
      error.textContent = t.broken;
    } finally {
      URL.revokeObjectURL(url);
      button.textContent = button.dataset['idle'] ?? '';
      input.value = '';
    }
  };
  input.addEventListener('change', () => {
    const file = input.files?.[0];
    if (file) void take(file);
  });
  $('[data-photo="turn"]')?.addEventListener('click', () => {
    if (!photo) return;
    photo = quarter(photo);
    show();
    keep();
  });
  $('[data-photo="change"]')?.addEventListener('click', () => input.click());
  $('[data-photo="remove"]')?.addEventListener('click', () => {
    photo = null;
    keep();
    show();
    input.focus();
  });
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => {
    e.preventDefault();
    const file = e.dataTransfer?.files[0];
    if (!file) return;
    slot.scrollIntoView({ behavior: 'instant' });
    void take(file);
  });

  const saved = recall('photo');
  if (!saved) return own;
  open(saved)
    .then((image) => {
      const c = document.createElement('canvas');
      c.width = image.width;
      c.height = image.height;
      c.getContext('2d')?.drawImage(image, 0, 0);
      photo = c;
      show();
    })
    .catch(() => remember('photo', null));
  return own;
}
