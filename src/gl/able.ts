const SHADERS = [
  `#version 300 es
void main() { gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0, 1); }`,
  `#version 300 es
precision highp float; out vec4 frag;
void main() {
  float x = gl_FragCoord.x * .01, y = gl_FragCoord.y * .01;
  for (int i = 0; i < 2000; i++) { x = sin(x * 1.7 + y); y = cos(y * 1.3 - x); }
  frag = vec4(x, y, 0, 1);
}`,
];

/**
 * Is there a graphics card behind this WebGL? A processor that stands in for one needs seconds for a frame, and
 * would show this evening as a series of photographs. We have those. So: ask, look at the name, then set it a
 * small task that a card does in a few milliseconds.
 */
export function able(): boolean {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
  if (!gl) return false;
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : '';
  let ok = !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(name);
  if (ok) {
    const program = gl.createProgram();
    SHADERS.forEach((source, i) => {
      const shader = gl.createShader(i ? gl.FRAGMENT_SHADER : gl.VERTEX_SHADER);
      if (!shader) return;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    });
    gl.linkProgram(program);
    ok = gl.getProgramParameter(program, gl.LINK_STATUS) as boolean;
    gl.useProgram(program);
    const dot = new Uint8Array(4);
    let best = Infinity;
    // The first go may pay for something else, or the card may be busy with another page.
    for (let i = 0; ok && i < 3 && best > 70; i++) {
      const from = performance.now();
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, dot);
      best = Math.min(best, performance.now() - from);
    }
    ok &&= best <= 70;
  }
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return ok;
}
