import { DEEP } from '../state/deck';

type V3 = readonly [number, number, number];
export type PlaceName = 'lake' | 'washing' | 'snow';

interface Step {
  /** Metres from where the photographer stood: right, up, forward. */
  readonly at: V3;
  /** What is looked at, in the same metres. */
  readonly look: V3;
  readonly focal: number;
  readonly aperture: number;
}

export interface Place {
  readonly layers: Readonly<
    Record<
      string,
      {
        readonly kind?: 'WATER' | 'CLOTH' | 'BRANCH' | 'GRASS' | 'GLOW';
        readonly sway?: number;
        readonly shade?: boolean;
      }
    >
  >;
  readonly air?: {
    readonly count: number;
    readonly low: V3;
    readonly size: V3;
    /** Metres a second. */
    readonly drift: V3;
    readonly curl: number;
    readonly big: number;
    readonly tint: V3;
  };
  /** A shadow that moves: eight poses in one picture, and where they fall on the film. */
  readonly shade?: {
    readonly box: readonly [number, number, number, number];
    readonly pose: (seconds: number) => number;
  };
  /** Evenly spaced along the way in. The first one is the photographer's own place. */
  readonly way: readonly [Step, ...Step[]];
  /** Length of a stride; the head goes up and down with it. */
  readonly stride: number;
}

/** Up, a wave, another one, down, and a rest long enough to make one doubt it. */
const wave = (t: number): number => {
  const k = t % 5.2;
  if (k > 3.9) return 0;
  const lift = Math.min(1, k / 0.6) * Math.min(1, (3.9 - k) / 0.7);
  const e = lift * lift * (3 - 2 * lift);
  return e * (4.6 + 2.2 * Math.sin(k * 5.4));
};

export const PLACES: Record<PlaceName, Place> = {
  lake: {
    layers: {
      back: {},
      water: { kind: 'WATER' },
      heads: {},
      boat: {},
      jetty: {},
    },
    air: {
      count: 110,
      low: [-2.6, -0.8, -9],
      size: [5.2, 1.7, 8],
      drift: [0.03, 0, 0.02],
      curl: 0.22,
      big: 0.0045,
      tint: [2.2, 1.35, 0.55],
    },
    way: [
      { at: [0, 0, 0], look: [-0.6, -1.0, 6], focal: 4.2, aperture: 0.012 },
      { at: [-0.12, -0.03, 1.5], look: [-0.7, -0.8, 7], focal: 4, aperture: 0.014 },
      { at: [-0.3, -0.05, 2.9], look: [-0.7, -0.35, 10], focal: 9, aperture: 0.016 },
    ],
    stride: 0.72,
  },
  washing: {
    layers: {
      back: {},
      sheets0: { kind: 'CLOTH', sway: 0.05 },
      sheets1: { kind: 'CLOTH', sway: 0.045, shade: true },
      sheets2: { kind: 'CLOTH', sway: 0.045, shade: true },
      sheets3: { kind: 'CLOTH', sway: 0.05 },
      sheets4: { kind: 'CLOTH', sway: 0.05 },
      line: {},
      grass: { kind: 'GRASS', sway: 0.0012 },
    },
    air: {
      count: 80,
      low: [-3.5, -0.9, -13],
      size: [7, 2.6, 12],
      drift: [0.16, 0.02, 0.05],
      curl: 0.16,
      big: 0.007,
      tint: [1.5, 1.35, 1.05],
    },
    shade: { box: [0.41, 0.2, 0.17, 0.52], pose: wave },
    way: [
      { at: [0, 0, 0], look: [-0.75, 0.22, 6.4], focal: 6.4, aperture: 0.014 },
      { at: [-0.35, 0.12, 2.6], look: [-0.85, 0.3, 6.6], focal: 3.8, aperture: 0.014 },
      { at: [-0.72, 0.3, 5.7], look: [-0.9, 0.42, 12], focal: 1.2, aperture: 0.014 },
      { at: [-0.8, 0.34, 7.4], look: [-0.9, 0.5, 20], focal: 24, aperture: 0.02 },
    ],
    stride: 0.76,
  },
  snow: {
    layers: {
      back: {},
      ground: {},
      house: {},
      trees: { kind: 'BRANCH', sway: 0.0008 },
      glow: { kind: 'GLOW' },
    },
    air: {
      count: 1500,
      low: [-8, -1.8, -17],
      size: [16, 7, 16.6],
      drift: [0.32, -0.85, 0.12],
      curl: 0.13,
      big: 0.013,
      tint: [0.62, 0.68, 0.82],
    },
    way: [
      { at: [0, 0, 0], look: [0, -0.02, 14], focal: 13, aperture: 0.02 },
      { at: [-0.35, -0.02, 3.4], look: [-0.5, -0.05, 14], focal: 10, aperture: 0.024 },
      { at: [-0.75, 0.02, 7.6], look: [-0.9, 0, 15], focal: 6.2, aperture: 0.02 },
    ],
    stride: 0.62,
  },
};

export const isPlace = (id: string): id is PlaceName => id in PLACES && DEEP.includes(id);
