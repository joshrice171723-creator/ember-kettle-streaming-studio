// Composite the already posed surface as one image. Multiplying each ArtMesh's
// opacity individually makes back hair, ears and eyelids visible through skin.
const fragment = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec2 origin;
uniform vec2 inverseScale;
uniform vec2 extent;
uniform float phase;
uniform float direction;
uniform float nextView;
uniform float headSurface;
void main() {
  vec2 art = (outputFrame.xy + vTextureCoord * inputSize.xy - origin) * inverseScale;
  float x = 668.0 + direction * (art.x - 668.0);
  float edge = mix(extent.y + 34.0, extent.x - 34.0, phase)
    + 13.0 * sin((art.y - 350.0) / 137.0);
  float reveal = smoothstep(edge - 5.0, edge + 5.0, x);
  // The older surface covers the feather until the new surface is opaque.
  float keep = 1.0 - smoothstep(edge + 5.0, edge + 6.5, x);
  // Keep the nose and mouth together when the wipe reaches the face.
  // The neighbouring paintings are registered before this ownership change.
  float face = headSurface * smoothstep(670.0, 710.0, x)
    * smoothstep(370.0, 410.0, art.y) * (1.0 - smoothstep(650.0, 690.0, art.y));
  float owner = step(0.25, phase);
  reveal = mix(reveal, owner, face);
  keep = mix(keep, 1.0 - owner, face);
  gl_FragColor = texture2D(uSampler, vTextureCoord) * mix(keep, reveal, nextView);
}`;

export function turnSurface(PIXI, display, head, stage) {
  const filter = new PIXI.Filter(undefined, fragment, {
    origin: new Float32Array(2), inverseScale: new Float32Array(2),
    extent: new Float32Array(head ? [295, 1040] : [54, 1282]), phase: 0, direction: 1, nextView: 0,
    headSurface: head ? 1 : 0,
  });
  const filters = [filter];
  return (fraction, isNext, sign, transform) => {
    display.renderable = fraction > 0;
    display.alpha = 1;
    if (fraction <= 0 || fraction >= 1) { if (display.filters) display.filters = null; return; }
    const u = filter.uniforms;
    u.phase = isNex