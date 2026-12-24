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
        readonly kind?: 'WATER' | 'CLOTH' | 'BRANCH' | 'GRASS' | 'GLOW' | 'NEAR';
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
    /** How much further out of focus it may be than the things that stand there. */
    readonly soft?: number;
    readonly tint: V3;
  };
  /** A shadow that moves: eight poses in one picture, and where they fall on the film. */
  readonly shade?: {
    readonly box: readonly [number, number, number, number];
    readonly pose: (seconds: number) => number;
  };
  /** A window somebody's shadow crosses while one stands there, on the film. */
  readonly window?: readonly [number, number, number, number];
  /** Evenly spaced along the way in. The first one is the photographer's own place. */
  readonly way: readonly [Step, ...Step[]];
  /** The same way for an upright screen, which sees less to the sides and has to stop sooner. */
  readonly tall?: readonly [Step, ...Step[]];
  /** How much brighter it is there than on the cloth of the screen. */
  readonly light?: number;
  /** Part of the way, 0..1 like the depth, where something is right in front of one's face: walked, never stood in. */
  readonly pass?: readonly [number, number];
  /** Below 1 for a long way. */
  readonly pace?: number;
  /** What is underfoot, for the ear. */
  readonly ground: 'wood' | 'grass' | 'snow';
  /** Length of a stride; the head goes up and down with it. */
  readonly stride: number;
}

/** Three waves, and a rest long enough to make one doubt it. The eight poses are one swing of the arm and back. */
const wave = (t: number): number => {
  const k = Math.min(1, (t % 5.6) / 3.5);
  return 24 * k * k * (3 - 2 * k);
};

export const PLACES: Record<PlaceName, Place> = {
  lake: {
    layers: {
      back: {},
      water: { kind: 'WATER' },
      heads: {},
      jetty: {},
      boat: {},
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
      { at: [0, 0, 0], look: [0.2, -1.0, 6], focal: 5, aperture: 0.004 },
      { at: [0.16, -0.03, 0.95], look: [0.45, -0.95, 7], focal: 7, aperture: 0.004 },
      { at: [0.36, -0.04, 1.75], look: [0.65, -1.15, 9], focal: 9, aperture: 0.0028 },
    ],
    ground: 'wood',
    light: 1.2,
    stride: 0.72,
  },
  washing: {
    layers: {
      back: {},
      line: {},
      sheets0: { kind: 'CLOTH', sway: 0.05 },
      sheets1: { kind: 'CLOTH', sway: 0.045, shade: true },
      sheets2: { kind: 'CLOTH', sway: 0.045, shade: true },
      sheets3: { kind: 'CLOTH', sway: 0.05 },
      sheets4: { kind: 'CLOTH', sway: 0.05 },
      grass: { kind: 'GRASS', sway: 0.0012 },
    },
    air: {
      count: 260,
      low: [-3.5, -0.9, -15],
      size: [7, 3.4, 14],
      drift: [0.16, 0.02, 0.05],
      curl: 0.16,
      big: 0.013,
      soft: 3,
      tint: [1.5, 1.35, 1.05],
    },
    shade: { box: [0.29945, 0.21156, 0.3732, 0.48621], pose: wave },
    way: [
      { at: [0, 0, 0], look: [-0.05, 0.05, 6.4], focal: 6.4, aperture: 0.007 },
      { at: [-0.04, 0.04, 2.6], look: [-0.08, 0.08, 6.6], focal: 3.8, aperture: 0.008 },
      { at: [-0.1, 0.12, 5.7], look: [-0.2, 0.2, 12], focal: 1.2, aperture: 0.01 },
      { at: [-0.2, 0.2, 7.4], look: [-0.8, 1.5, 20], focal: 30, aperture: 0.0025 },
    ],
    pass: [0.78, 0.93],
    ground: 'grass',
    light: 1.18,
    stride: 0.76,
  },
  snow: {
    layers: {
      back: {},
      ground: {},
      trees: { kind: 'BRANCH', sway: 0.0008 },
      house: {},
      glow: { kind: 'GLOW' },
      step: { kind: 'NEAR' },
      door: { kind: 'NEAR' },
    },
    air: {
      count: 1500,
      low: [-8, -1.8, -17],
      size: [16, 7, 16.6],
      drift: [0.32, -0.85, 0.12],
      curl: 0.13,
      big: 0.013,
      tint: [1.15, 1.22, 1.4],
    },
    way: [
      { at: [0, 0, 0], look: [0, -0.02, 14], focal: 13, aperture: 0.01 },
      { at: [-0.12, -0.02, 3.6], look: [-0.25, 0, 14], focal: 10, aperture: 0.012 },
      { at: [-0.3, 0.02, 7.6], look: [-0.38, 0.05, 14], focal: 6, aperture: 0.012 },
      { at: [-0.28, -0.04, 10.5], look: [-0.36, -0.36, 13.5], focal: 3, aperture: 0.009 },
    ],
    window: [0.43, 0.449, 0.07, 0.1],
    ground: 'snow',
    light: 1.45,
    tall: [
      { at: [0, 0, 0], look: [0, -0.02, 14], focal: 13, aperture: 0.01 },
      { at: [-0.12, -0.02, 2.6], look: [-0.3, -0.1, 14], focal: 11, aperture: 0.01 },
      { at: [-0.25, 0, 5.4], look: [-0.4, -0.2, 14], focal: 8, aperture: 0.01 },
      { at: [-0.35, 0, 8.3], look: [-0.36, -0.45, 13.5], focal: 5.2, aperture: 0.01 },
    ],
    pace: 0.82,
    stride: 0.8,
  },
};

export const isPlace = (id: string): id is PlaceName => id in PLACES && DEEP.includes(id);
