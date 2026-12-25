/** The order of the evening. Build and browser read the same list. */
export type Film = 'lake' | 'dive' | 'washing' | 'tent' | 'picnic' | 'cat' | 'snow';
export type Card = 'title' | 'yours' | 'name' | 'price' | 'ask' | 'white';

export interface Station {
  readonly id: string;
  readonly slide: { film: Film } | { card: Card };
  /** Where the middle of an upright crop falls, 0..1 across the slide. */
  readonly focal?: number;
}

export const DECK = [
  { id: 'title', slide: { card: 'title' } },
  { id: 'lake', slide: { film: 'lake' }, focal: 0.5 },
  { id: 'dive', slide: { film: 'dive' }, focal: 0.64 },
  { id: 'washing', slide: { film: 'washing' }, focal: 0.5 },
  { id: 'tent', slide: { film: 'tent' }, focal: 0.55 },
  { id: 'picnic', slide: { film: 'picnic' }, focal: 0.34 },
  { id: 'cat', slide: { film: 'cat' }, focal: 0.7 },
  { id: 'yours', slide: { card: 'yours' } },
  { id: 'price', slide: { card: 'price' } },
  { id: 'ask', slide: { card: 'ask' } },
  { id: 'snow', slide: { film: 'snow' }, focal: 0.45 },
  { id: 'lights', slide: { card: 'white' } },
] as const satisfies readonly Station[];

/** Slides that can be walked into: their layers are in public/places. */
export const DEEP: readonly string[] = ['lake', 'washing', 'snow'];

export type StationId = (typeof DECK)[number]['id'];
export const indexOf = (id: string): number => DECK.findIndex((s) => s.id === id);
