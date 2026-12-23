import {
  BufferAttribute,
  BufferGeometry,
  Camera,
  GLSL3,
  type IUniform,
  Mesh,
  Scene,
  ShaderMaterial,
  type WebGLRenderer,
  type WebGLRenderTarget,
} from 'three';

const VERTEX = `out vec2 vT; void main() { vT = position.xy * .5 + .5; gl_Position = vec4(position.xy, 0., 1.); }`;
const geometry = new BufferGeometry();
geometry.setAttribute(
  'position',
  new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3),
);
const eye = new Camera();

/** One full-screen triangle with one shader. */
export class Pass {
  readonly material: ShaderMaterial;
  private readonly scene = new Scene();

  constructor(
    fragment: string,
    readonly uniforms: Record<string, IUniform>,
    defines: Record<string, number> = {},
  ) {
    this.material = new ShaderMaterial({
      glslVersion: GLSL3,
      vertexShader: VERTEX,
      fragmentShader: `in vec2 vT; out vec4 frag;\n${fragment}`,
      uniforms,
      defines,
      depthTest: false,
      depthWrite: false,
    });
    const mesh = new Mesh(geometry, this.material);
    mesh.frustumCulled = false;
    this.scene.add(mesh);
  }

  set(name: string, value: unknown): void {
    const slot = this.uniforms[name];
    if (slot) slot.value = value;
  }

  compile(renderer: WebGLRenderer): Promise<unknown> {
    return renderer.compileAsync(this.scene, eye);
  }

  render(renderer: WebGLRenderer, target: WebGLRenderTarget | null): void {
    renderer.setRenderTarget(target);
    renderer.render(this.scene, eye);
  }

  dispose(): void {
    this.material.dispose();
  }
}
