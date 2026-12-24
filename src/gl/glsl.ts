/** Everything a surface needs to know about the one lamp in the room. */
export const LIGHT = /* glsl */ `
uniform vec3 uZone[6];
uniform vec3 uLamp, uMoon, uLeak;
uniform sampler2D uSlide;
uniform vec4 uRect;   // centre x, y and half width, height of the picture on the screen
uniform vec4 uCrop;   // which part of the film is shown: offset, scale
uniform float uWall;  // z of the screen
uniform vec3 uLens;
uniform float uGain, uTime, uShutter, uTeeth;
const float PI = 3.14159265;

/** The shadow of the drum's eighty teeth, thrown round the room by the light that gets out between them. */
float teeth(vec3 p) {
  float s = sin(atan(p.z - 1.2, p.x - .32) * 80. + uTeeth * 2. * PI);
  return 1. + .42 * s * smoothstep(.1, .5, length(p.xz - vec2(.32, 1.2)));
}

float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float hash3(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float noise3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
  return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
vec2 film(vec2 uv) { return uCrop.xy + uv * uCrop.zw; }

/** Share of a blurred lobe, w wide, that lands on the unit square. A plain box filter, exact and cheap. */
float share(float u, float w) { return clamp((min(u + w, 1.) - max(u - w, 0.)) / (2. * w), 0., 1.); }

/** The slide as a glossy thing sees it: follow the reflected ray to the screen, blur by roughness. */
vec3 mirror(vec3 P, vec3 R, float rough) {
  if (R.z > -.02) return vec3(0);
  float t = (uWall - P.z) / R.z;
  if (t < 0.) return vec3(0);
  vec2 q = ((P + R * t).xy - uRect.xy) / uRect.zw * .5 + .5;
  float w = max(rough * rough * t * 1.1, .004);
  vec2 s = vec2(w / (2. * uRect.z), w / (2. * uRect.w));
  float k = share(q.x, s.x) * share(q.y, s.y);
  return textureLod(uSlide, film(clamp(q, .02, .98)), clamp(log2(s.x * 1536.) - .5, 0., 9.)).rgb * k * uGain;
}

/** Six small lamps standing in for the screen: for things too small or too mobile to bake. */
vec3 zones(vec3 P, vec3 N, float wrap) {
  vec3 e = vec3(0);
  float area = uRect.z * uRect.w * 4. / 6.;
  for (int i = 0; i < 6; i++) {
    float c = float(i % 3) - 1., r = i < 3 ? .5 : -.5;
    vec3 d = vec3(uRect.x + c * uRect.z * 2. / 3., uRect.y + r * uRect.w, uWall) - P;
    float l2 = dot(d, d); d /= sqrt(l2);
    e += uZone[i] * max(0., (dot(N, d) + wrap) / (1. + wrap)) * max(0., -d.z) / l2;
  }
  return e * area / PI * 6.5;
}
`;

export const BEAM = /* glsl */ `
uniform sampler2D uHand;
uniform float uHandOn, uDrop;
const float HAND = .36; // how far down the beam the hand is held

/** s runs from 0 at the lens to 1 at the screen; xy is the place on the picture this ray is heading for. */
vec3 along(vec3 P) {
  float s = (P.z - uLens.z) / (uWall - uLens.z);
  vec3 q = uLens + (P - uLens) / max(s, .001);
  return vec3((q.xy - uRect.xy) / uRect.zw * .5 + .5, s);
}
float hand(vec2 uv, float soft) { return 1. - uHandOn * (1. - textureLod(uHand, uv, soft).r); }
`;
