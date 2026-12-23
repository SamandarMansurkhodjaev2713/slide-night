type V3 = readonly [number, number, number];

/** Where somebody is sitting. Three.js axes: the screen is at z -2.55, the projector at z +1.2. */
export interface Shot {
  readonly eye: V3;
  readonly at: V3;
  /** Vertical field of view, degrees, at the reference proportions of the frame. */
  readonly fov: number;
  /** Lens shift, in half-frames: keeps verticals straight while the picture moves aside for the words. */
  readonly shift: readonly [number, number];
  /** What the camera is focused on, metres away along its axis. */
  readonly focal: number;
  /** Aperture diameter, metres. */
  readonly aperture: number;
  /** Drift over the length of the section. */
  readonly push: V3;
  readonly exposure?: number;
  /** How thick the air is; 1 unless the camera looks straight into the lamp. */
  readonly air?: number;
  /** Inside the projector. */
  readonly gate?: boolean;
}

type Names =
  | 'title'
  | 'lake'
  | 'dive'
  | 'washing'
  | 'tent'
  | 'picnic'
  | 'cat'
  | 'yours'
  | 'price'
  | 'ask'
  | 'snow'
  | 'lights'
  | 'menu'
  | 'order'
  | 'lost'
  | 'intro'
  | 'exit';

export const WIDE: Record<Names, Shot> = {
  title: {
    eye: [-0.36, 1.2, 2.08],
    at: [0.72, 0.98, -0.9],
    fov: 42,
    shift: [0.0, 0],
    focal: 1.3,
    aperture: 0.0032,
    push: [0.05, -0.02, -0.08],
  },
  lake: {
    eye: [-0.62, 1.24, 1.42],
    at: [0.42, 1.2, -2.55],
    fov: 34,
    shift: [0.36, 0.06],
    focal: 3.95,
    aperture: 0.012,
    push: [0.05, 0, -0.16],
  },
  dive: {
    eye: [0.75, 0.36, 0.36],
    at: [0, 0.86, -2.55],
    fov: 48,
    shift: [0.24, -0.02],
    focal: 1.75,
    aperture: 0.006,
    push: [-0.05, 0.02, -0.08],
  },
  washing: {
    eye: [0.72, 1.46, 0.55],
    at: [0, 1.34, -2.55],
    fov: 41,
    shift: [0.32, 0],
    focal: 3.2,
    aperture: 0.01,
    push: [0, 0, -0.08],
  },
  tent: {
    eye: [-0.05, 0.024, 0.14],
    at: [0.001, 0, 0],
    fov: 23,
    shift: [0.42, 0],
    focal: 0.15,
    aperture: 0.0035,
    push: [0.014, -0.004, -0.006],
    gate: true,
    exposure: 1,
  },
  picnic: {
    eye: [1.86, 1.16, -0.18],
    at: [-0.52, 1.12, -2.3],
    fov: 42,
    shift: [-0.45, 0.02],
    focal: 2.9,
    aperture: 0.01,
    push: [-0.1, 0, 0.04],
  },
  cat: {
    eye: [-0.28, 1.36, 5.0],
    at: [-0.12, 1.24, -2.55],
    fov: 24,
    shift: [0.05, 0],
    focal: 6.4,
    aperture: 0.007,
    push: [0.02, 0, -0.22],
  },
  yours: {
    eye: [-0.62, 1.46, 0.6],
    at: [0, 1.34, -2.55],
    fov: 41,
    shift: [-0.32, 0],
    focal: 3.2,
    aperture: 0.01,
    push: [0, 0, -0.08],
  },
  price: {
    eye: [-0.3, 1.02, 1.95],
    at: [0.3, 1.12, -2.55],
    fov: 33,
    shift: [0.35, 0.03],
    focal: 4.5,
    aperture: 0.012,
    push: [0.04, 0, -0.1],
  },
  ask: {
    eye: [-0.86, 1.05, -2.3],
    at: [0.1, 0.74, 1.2],
    fov: 50,
    shift: [-0.2, 0],
    focal: 3.2,
    aperture: 0.008,
    push: [0.08, 0, 0.1],
    air: 0.3,
    exposure: 0.92,
  },
  snow: {
    eye: [1.1, 1.5, 2.55],
    at: [0.0, 1.0, -2.55],
    fov: 38,
    shift: [0.12, 0],
    focal: 5.0,
    aperture: 0.012,
    push: [-0.05, 0, -0.14],
  },
  lights: {
    eye: [0.98, 1.98, 2.86],
    at: [-0.5, 0.86, -0.6],
    fov: 47,
    shift: [0.34, 0],
    focal: 2.6,
    aperture: 0.006,
    push: [-0.06, -0.05, -0.1],
    exposure: 1.05,
  },
  menu: {
    eye: [0.32, 1.31, 1.73],
    at: [0.32, 1.035, 1.2],
    fov: 38,
    shift: [0.41, -0.06],
    focal: 0.54,
    aperture: 0.007,
    push: [0, 0, 0],
  },
  order: {
    eye: [-0.95, 1.22, 2.35],
    at: [-0.42, 0.52, 1.16],
    fov: 40,
    shift: [0.42, 0],
    focal: 1.4,
    aperture: 0.006,
    push: [0.03, -0.03, -0.05],
  },
  lost: {
    eye: [-0.2, 1.24, 0.9],
    at: [0, 1.3, -2.55],
    fov: 34,
    shift: [0.3, 0.03],
    focal: 3.4,
    aperture: 0.01,
    push: [0, 0, -0.1],
  },
  // The first thing anyone sees of the evening: the vents, a hand's width away.
  intro: {
    eye: [-0.06, 0.93, 1.5],
    at: [0.3, 0.868, 1.12],
    fov: 34,
    shift: [0.0, 0],
    focal: 0.44,
    aperture: 0.008,
    push: [0, 0, 0],
  },
  // Out of the gate and up past the drum.
  exit: {
    eye: [0.2275, 1.02, 1.3],
    at: [0.24, 0.96, 1.1],
    fov: 40,
    shift: [0, 0],
    focal: 0.2,
    aperture: 0.006,
    push: [0, 0, 0],
  },
};

export const TALL: Record<Names, Shot> = {
  title: {
    eye: [0.02, 1.26, 2.5],
    at: [0.0, 1.2, -2.55],
    fov: 29.5,
    shift: [0, 0.08],
    focal: 5,
    aperture: 0.01,
    push: [0, 0, -0.08],
  },
  lake: {
    eye: [-0.3, 1.2, 1.0],
    at: [0.0, 1.2, -2.55],
    fov: 40.5,
    shift: [0, 0.08],
    focal: 3.5,
    aperture: 0.01,
    push: [0.03, 0, -0.08],
  },
  dive: {
    eye: [0.3, 0.36, -0.3],
    at: [0.02, 1.0, -2.55],
    fov: 62,
    shift: [0, 0.12],
    focal: 1.8,
    aperture: 0.005,
    push: [-0.03, 0, -0.04],
  },
  washing: {
    eye: [0, 1.25, 0.2],
    at: [0, 1.25, -2.55],
    fov: 50.5,
    shift: [0, 0.06],
    focal: 2.75,
    aperture: 0.008,
    push: [0, 0, -0.05],
  },
  tent: {
    eye: [-0.04, 0.02, 0.2],
    at: [0, 0, 0],
    fov: 31,
    shift: [0, 0.34],
    focal: 0.205,
    aperture: 0.006,
    push: [0.01, -0.003, -0.006],
    gate: true,
  },
  picnic: {
    eye: [0.72, 1.2, 0.3],
    at: [-0.04, 1.2, -2.55],
    fov: 50,
    shift: [0, 0.13],
    focal: 2.9,
    aperture: 0.008,
    push: [-0.06, 0, -0.04],
  },
  cat: {
    eye: [-0.16, 1.3, 5.0],
    at: [-0.06, 1.2, -2.55],
    fov: 22,
    shift: [0, 0.1],
    focal: 7.5,
    aperture: 0.02,
    push: [0.01, 0, -0.2],
  },
  yours: {
    eye: [0, 1.25, 0.2],
    at: [0, 1.25, -2.55],
    fov: 50.5,
    shift: [0, 0.09],
    focal: 2.75,
    aperture: 0.008,
    push: [0, 0, -0.05],
  },
  price: {
    eye: [0.1, 1.2, 1.2],
    at: [0, 1.2, -2.55],
    fov: 38.5,
    shift: [0, 0.11],
    focal: 3.8,
    aperture: 0.01,
    push: [0, 0, -0.08],
  },
  ask: {
    eye: [-0.5, 1.12, -2.35],
    at: [0.14, 0.82, 1.2],
    fov: 52,
    shift: [0, 0.4],
    focal: 3.4,
    aperture: 0.006,
    push: [0.04, 0, 0.08],
    air: 0.3,
    exposure: 0.92,
  },
  snow: {
    eye: [0.25, 1.28, 2.2],
    at: [0, 1.2, -2.55],
    fov: 31,
    shift: [0, 0.08],
    focal: 4.7,
    aperture: 0.01,
    push: [-0.03, 0, -0.1],
  },
  lights: {
    eye: [0.62, 2.0, 2.95],
    at: [-0.16, 0.86, -0.4],
    fov: 52,
    shift: [0, 0.26],
    focal: 2.6,
    aperture: 0.005,
    push: [-0.03, -0.04, -0.06],
  },
  menu: {
    eye: [0.32, 1.36, 1.8],
    at: [0.32, 1.02, 1.2],
    fov: 55,
    shift: [0, 0.5],
    focal: 0.62,
    aperture: 0.006,
    push: [0, 0, 0],
  },
  order: {
    eye: [-0.62, 1.36, 2.3],
    at: [-0.4, 0.5, 1.2],
    fov: 46,
    shift: [0, 0.6],
    focal: 1.4,
    aperture: 0.005,
    push: [0, -0.02, -0.03],
  },
  lost: {
    eye: [0, 1.25, 0.2],
    at: [0, 1.25, -2.55],
    fov: 50.5,
    shift: [0, 0.12],
    focal: 2.75,
    aperture: 0.008,
    push: [0, 0, -0.05],
  },
  // The first thing anyone sees of the evening: the vents, a hand's width away.
  intro: {
    eye: [-0.1, 0.95, 1.56],
    at: [0.28, 0.85, 1.12],
    fov: 46,
    shift: [0.0, 0],
    focal: 0.44,
    aperture: 0.008,
    push: [0, 0, 0],
  },
  // Out of the gate and up past the drum.
  exit: {
    eye: [0.2275, 1.02, 1.3],
    at: [0.24, 0.96, 1.1],
    fov: 40,
    shift: [0, 0],
    focal: 0.2,
    aperture: 0.006,
    push: [0, 0, 0],
  },
};
export type ShotName = Names;
