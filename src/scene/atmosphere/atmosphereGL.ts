// v51: haze.ts and glow.ts drawn in WebGL, as effects of the composer. hazeGPU.ts and EffectsGPU.tsx are the same for WebGPU.
import { BlendFunction, BloomEffect, Effect, EffectAttribute } from 'postprocessing'
import { Color, Matrix4, ShaderMaterial, Uniform, Vector2, type Camera, type Texture, type WebGLRenderer, type WebGLRenderTarget } from 'three'
import { GLOW_MOST } from './glow'
import type { Haze } from './haze'

/** What BloomEffect starts from: the picture where it is marked (glow.ts), black elsewhere. */
class MarkedMaterial extends ShaderMaterial {
  constructor() {
    super({
      name: 'MarkedMaterial',
      uniforms: { inputBuffer: new Uniform(null) },
      vertexShader: 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform highp sampler2D inputBuffer;
        varying vec2 vUv;
        void main() {
          vec4 drawn = texture2D(inputBuffer, vUv);
          gl_FragColor = vec4(min(drawn.rgb, vec3(${GLOW_MOST.toFixed(1)})) * clamp(drawn.a - 1.0, 0.0, 1.0), 1.0);
        }`,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
  }

  set inputBuffer(value: Texture | null) {
    this.uniforms.inputBuffer.value = value
  }
}

/** matched by eye to what WebGPU's bloom draws */
const STRENGTH_GL = 0.9
const RADIUS_GL = 0.7

/**
 * The glow, gathered by the haze before it (HazeEffect) rather than in its own turn: every pass of the composer ends by
 * cutting the alpha to 1, and with the blur on the haze is a pass of its own, after which no mark is left.
 */
export class GlowEffect extends BloomEffect {
  constructor() {
    super({ blendFunction: BlendFunction.ADD, mipmapBlur: true, intensity: STRENGTH_GL, radius: RADIUS_GL, levels: 6 })
    this.luminancePass.fullscreenMaterial.dispose()
    this.luminancePass.fullscreenMaterial = new MarkedMaterial()
  }

  gather(renderer: WebGLRenderer, picture: WebGLRenderTarget): void {
    super.update(renderer, picture)
  }

  /** Its own turn in the composer: gathered already. */
  override update(): void {}
}

const HAZE_FRAGMENT = /* glsl */ `
uniform vec3 hazeColor;
uniform float hazeDensity;
uniform vec2 lotHalf;
uniform mat4 unproject;
uniform mat4 place;
void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  vec4 view = unproject * vec4(vec3(uv, depth) * 2.0 - 1.0, 1.0);
  vec3 world = (place * vec4(view.xyz / view.w, 1.0)).xyz;
  float beyond = length(max(abs(world.xz) - lotHalf, 0.0));
  float share = depth < 1.0 ? 1.0 - exp(-beyond * hazeDensity) : 0.0;
  outputColor = vec4(mix(inputColor.rgb, hazeColor, share), inputColor.a);
}`

export class HazeEffect extends Effect {
  private readonly glow: GlowEffect
  private readonly camera: Camera

  constructor(glow: GlowEffect, camera: Camera) {
    super('HazeEffect', HAZE_FRAGMENT, {
      blendFunction: BlendFunction.SRC,
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map<string, Uniform>([
        ['hazeColor', new Uniform(new Color())],
        ['hazeDensity', new Uniform(0)],
        ['lotHalf', new Uniform(new Vector2())],
        ['unproject', new Uniform(new Matrix4())],
        ['place', new Uniform(new Matrix4())],
      ]),
    })
    this.glow = glow
    this.camera = camera
  }

  override update(renderer: WebGLRenderer, picture: WebGLRenderTarget): void {
    this.glow.gather(renderer, picture)
    // Read here, once the scene is drawn: earlier in the frame the camera still stands where it did in the last one.
    this.uniforms.get('unproject')!.value.copy(this.camera.projectionMatrixInverse)
    this.uniforms.get('place')!.value.copy(this.camera.matrixWorld)
  }

  set({ color, density, half }: Haze & { half: Vector2 }): void {
    this.uniforms.get('hazeColor')!.value.copy(color)
    this.uniforms.get('hazeDensity')!.value = density
    this.uniforms.get('lotHalf')!.value.copy(half)
  }
}
